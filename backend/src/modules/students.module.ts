import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { and, asc, count, eq, ilike, inArray, or, SQL } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { MANAGERS, Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { normalizePhone } from '../common/phone';
import { owned, randomPin } from '../common/access';
import { MessagingService } from './messaging.module';

const uuid = z.string().uuid();
const GuardianIn = z.object({ name: z.string().min(2), phone: z.string().min(9), relationship: z.string().optional(), email: z.string().email().optional() });
const StudentIn = z.object({
  admNo: z.string().min(1),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  gender: z.enum(['M', 'F']).optional(),
  dob: z.string().optional(),
  upi: z.string().optional(),
  entryScore: z.number().optional(),
  streamId: uuid.optional(),
  guardians: z.array(GuardianIn).default([]),
});

@Injectable()
export class StudentsService {
  constructor(private msg: MessagingService) {}

  /** Insert or update a guardian (unique per school + phone) and link to student. */
  async linkGuardian(schoolId: string, studentId: string, g: z.infer<typeof GuardianIn>) {
    const phone = normalizePhone(g.phone);
    const [row] = await db.insert(schema.guardians)
      .values({ schoolId, name: g.name, phone, relationship: g.relationship, email: g.email })
      .onConflictDoUpdate({ target: [schema.guardians.schoolId, schema.guardians.phone], set: { name: g.name } })
      .returning();
    await db.insert(schema.studentGuardians).values({ studentId, guardianId: row.id }).onConflictDoNothing();
    return row;
  }

  async upsertStudent(schoolId: string, d: z.infer<typeof StudentIn>) {
    const { guardians, ...s } = d;
    const [st] = await db.insert(schema.students).values({ schoolId, ...s })
      .onConflictDoUpdate({
        target: [schema.students.schoolId, schema.students.admNo],
        set: { firstName: s.firstName, lastName: s.lastName, gender: s.gender, streamId: s.streamId, upi: s.upi, entryScore: s.entryScore },
      })
      .returning();
    for (const g of guardians) await this.linkGuardian(schoolId, st.id, g);
    return st;
  }

  /** Creates (or resets) a login for a student: admission number + school code + PIN. */
  async studentAccess(schoolId: string, studentId: string) {
    const st = await owned(await db.query.students.findFirst({ where: eq(schema.students.id, studentId) }), schoolId, 'Student');
    const pin = randomPin(6);
    const hash = await bcrypt.hash(pin, 10);
    if (st.userId) {
      await db.update(schema.users).set({ passwordHash: hash }).where(eq(schema.users.id, st.userId));
    } else {
      const [u] = await db.insert(schema.users).values({
        schoolId, name: `${st.firstName} ${st.lastName}`, username: st.admNo, role: 'STUDENT', passwordHash: hash,
      }).returning();
      await db.update(schema.students).set({ userId: u.id }).where(eq(schema.students.id, st.id));
    }
    return { login: st.admNo, pin };
  }

  /** Creates (or resets) a parent login and SMSes the PIN. */
  async guardianAccess(schoolId: string, guardianId: string) {
    const g = await owned(await db.query.guardians.findFirst({ where: eq(schema.guardians.id, guardianId) }), schoolId, 'Guardian');
    const pin = randomPin(6);
    const hash = await bcrypt.hash(pin, 10);
    if (g.userId) {
      await db.update(schema.users).set({ passwordHash: hash }).where(eq(schema.users.id, g.userId));
    } else {
      const [u] = await db.insert(schema.users).values({ schoolId, name: g.name, phone: g.phone, role: 'PARENT', passwordHash: hash }).returning();
      await db.update(schema.guardians).set({ userId: u.id }).where(eq(schema.guardians.id, g.id));
    }
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, schoolId) });
    await this.msg.send(schoolId, 'SMS', [g.phone],
      `${school?.name}: Your Kilelo parent login. Phone: 0${g.phone.slice(3)} PIN: ${pin}. School code: ${school?.code}`);
    return { login: g.phone, pin };
  }
}

@Controller('students')
@Roles(...STAFF)
export class StudentsController {
  constructor(private svc: StudentsService) {}

  @Get()
  async list(
    @SchoolId() sid: string,
    @Query('streamId') streamId?: string, @Query('classId') classId?: string, @Query('q') q?: string,
    @Query('status') status = 'ACTIVE', @Query('page') page = '1', @Query('size') size = '100',
  ) {
    const conds: SQL[] = [eq(schema.students.schoolId, sid)];
    if (status !== 'ALL') conds.push(eq(schema.students.status, status));
    if (streamId) conds.push(eq(schema.students.streamId, streamId));
    if (classId) conds.push(eq(schema.streams.classId, classId));
    if (q) conds.push(or(ilike(schema.students.firstName, `%${q}%`), ilike(schema.students.lastName, `%${q}%`), ilike(schema.students.admNo, `%${q}%`))!);
    const lim = Math.min(Number(size) || 100, 1000);
    const off = (Math.max(Number(page) || 1, 1) - 1) * lim;
    const where = and(...conds);
    const rows = await db.select({
      student: schema.students, stream: schema.streams.name, className: schema.classes.name, classId: schema.classes.id,
    }).from(schema.students)
      .leftJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
      .leftJoin(schema.classes, eq(schema.classes.id, schema.streams.classId))
      .where(where).orderBy(asc(schema.students.admNo)).limit(lim).offset(off);
    const [{ total }] = await db.select({ total: count() }).from(schema.students)
      .leftJoin(schema.streams, eq(schema.streams.id, schema.students.streamId)).where(where);
    return { total, items: rows.map((r) => ({ ...r.student, stream: r.stream, className: r.className, classId: r.classId })) };
  }

  @Get(':id')
  async get(@SchoolId() sid: string, @Param('id') id: string) {
    const st = await db.query.students.findFirst({
      where: and(eq(schema.students.id, id), eq(schema.students.schoolId, sid)),
      with: { stream: { with: { class: true } }, guardians: { with: { guardian: true } } },
    });
    if (!st) throw new NotFoundException('Student not found');
    return { ...st, guardians: st.guardians.map((g) => g.guardian) };
  }

  @Post() @Roles(...MANAGERS)
  async create(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(StudentIn, b);
    const dup = await db.query.students.findFirst({ where: and(eq(schema.students.schoolId, sid), eq(schema.students.admNo, d.admNo)) });
    if (dup) throw new BadRequestException(`Admission number ${d.admNo} already exists`);
    return this.svc.upsertStudent(sid, d);
  }

  @Patch(':id') @Roles(...MANAGERS)
  async update(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(StudentIn.omit({ guardians: true }).partial().extend({ status: z.enum(['ACTIVE', 'LEFT', 'GRADUATED', 'SUSPENDED']).optional(), biometricPin: z.string().optional() }), b);
    await db.update(schema.students).set(d).where(and(eq(schema.students.id, id), eq(schema.students.schoolId, sid)));
    return { ok: true };
  }

  @Delete(':id') @Roles(...MANAGERS)
  async remove(@SchoolId() sid: string, @Param('id') id: string) {
    await db.update(schema.students).set({ status: 'LEFT' }).where(and(eq(schema.students.id, id), eq(schema.students.schoolId, sid)));
    return { ok: true };
  }

  @Post(':id/guardians') @Roles(...MANAGERS)
  async addGuardian(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    await owned(await db.query.students.findFirst({ where: eq(schema.students.id, id) }), sid, 'Student');
    return this.svc.linkGuardian(sid, id, parse(GuardianIn, b));
  }

  @Delete(':id/guardians/:gid') @Roles(...MANAGERS)
  async unlinkGuardian(@SchoolId() sid: string, @Param('id') id: string, @Param('gid') gid: string) {
    await owned(await db.query.students.findFirst({ where: eq(schema.students.id, id) }), sid, 'Student');
    await db.delete(schema.studentGuardians).where(and(eq(schema.studentGuardians.studentId, id), eq(schema.studentGuardians.guardianId, gid)));
    return { ok: true };
  }

  @Post(':id/portal-access') @Roles(...MANAGERS)
  access(@SchoolId() sid: string, @Param('id') id: string) { return this.svc.studentAccess(sid, id); }

  @Post('guardians/:gid/portal-access') @Roles(...MANAGERS)
  guardianAccess(@SchoolId() sid: string, @Param('gid') gid: string) { return this.svc.guardianAccess(sid, gid); }

  /** End-of-year promotion: moves students stream-by-stream (matched by stream name) to the next class. */
  @Post('promote') @Roles(...MANAGERS)
  async promote(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ fromClassId: uuid, toClassId: uuid.nullable() }), b);
    const from = await db.select().from(schema.streams).where(and(eq(schema.streams.classId, d.fromClassId), eq(schema.streams.schoolId, sid)));
    if (!from.length) throw new BadRequestException('Class has no streams');
    if (d.toClassId === null) {
      // final class: graduate
      await db.update(schema.students).set({ status: 'GRADUATED' })
        .where(and(eq(schema.students.schoolId, sid), inArray(schema.students.streamId, from.map((s) => s.id))));
      return { graduated: true };
    }
    const to = await db.select().from(schema.streams).where(and(eq(schema.streams.classId, d.toClassId), eq(schema.streams.schoolId, sid)));
    let moved = 0;
    for (const s of from) {
      let target = to.find((t) => t.name.toLowerCase() === s.name.toLowerCase());
      if (!target) [target] = await db.insert(schema.streams).values({ schoolId: sid, classId: d.toClassId, name: s.name }).returning();
      const r = await db.update(schema.students).set({ streamId: target.id })
        .where(and(eq(schema.students.streamId, s.id), eq(schema.students.status, 'ACTIVE'))).returning({ id: schema.students.id });
      moved += r.length;
    }
    return { moved };
  }
}

@Module({ providers: [StudentsService], controllers: [StudentsController], exports: [StudentsService] })
export class StudentsModule {}

export { StudentIn, GuardianIn };
