import { BadRequestException, Body, Controller, Delete, Get, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { and, asc, eq, ne } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, MANAGERS, Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { normalizePhone } from '../common/phone';
import { owned, randomPin } from '../common/access';
import { MessagingService } from './messaging.module';

const uuid = z.string().uuid();

// ───────────────────────── School settings ─────────────────────────
@Controller('school')
export class SchoolController {
  @Get()
  async get(@SchoolId() sid: string) {
    const s = await db.query.schools.findFirst({ where: eq(schema.schools.id, sid) });
    if (!s) throw new BadRequestException('School missing');
    const { mpesaPasskey, mpesaConsumerKey, mpesaConsumerSecret, ...rest } = s;
    return { ...rest, mpesaConfigured: !!(mpesaPasskey && mpesaConsumerKey && mpesaConsumerSecret) };
  }

  @Patch() @Roles(...MANAGERS)
  async update(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({
      name: z.string().min(3), county: z.string(), phone: z.string(), email: z.string().email(), motto: z.string(),
      address: z.string(), logoUrl: z.string(), lateAfter: z.string().regex(/^\d{2}:\d{2}$/), smsSenderId: z.string(),
      mpesaShortcode: z.string(), mpesaPasskey: z.string(), mpesaConsumerKey: z.string(), mpesaConsumerSecret: z.string(),
    }).partial(), b);
    await db.update(schema.schools).set(d).where(eq(schema.schools.id, sid));
    return this.get(sid);
  }
}

// ───────────────────────── Staff ─────────────────────────
const StaffSchema = z.object({
  name: z.string().min(2),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  role: z.enum(['ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR']),
  tscNumber: z.string().optional(),
  initials: z.string().max(4).optional(),
  password: z.string().min(6).optional(),
});

@Controller('staff')
@Roles(...STAFF)
export class StaffController {
  constructor(private msg: MessagingService) {}

  @Get()
  async list(@SchoolId() sid: string) {
    const rows = await db.select().from(schema.users)
      .where(and(eq(schema.users.schoolId, sid), ne(schema.users.role, 'PARENT'), ne(schema.users.role, 'STUDENT')))
      .orderBy(asc(schema.users.name));
    return rows.map(({ passwordHash, ...u }) => u);
  }

  @Post() @Roles(...MANAGERS)
  async create(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(StaffSchema, b);
    if (!d.email && !d.phone) throw new BadRequestException('Email or phone is required');
    const password = d.password ?? randomPin(8);
    const initials = d.initials ?? d.name.split(/\s+/).map((p) => p[0]).join('').toUpperCase().slice(0, 3);
    try {
      const [u] = await db.insert(schema.users).values({
        schoolId: sid, name: d.name, email: d.email?.toLowerCase(), phone: normalizePhone(d.phone), role: d.role,
        tscNumber: d.tscNumber, initials, passwordHash: await bcrypt.hash(password, 10),
      }).returning();
      if (u.phone && !d.password) {
        await this.msg.send(sid, 'SMS', [u.phone], `Welcome to Kilelo. Login: ${u.email ?? u.phone} Password: ${password}`);
      }
      const { passwordHash, ...rest } = u;
      return { ...rest, tempPassword: d.password ? undefined : password };
    } catch (e: any) {
      if (String(e?.code) === '23505') throw new BadRequestException('A user with that email already exists');
      throw e;
    }
  }

  @Patch(':id') @Roles(...MANAGERS)
  async update(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(StaffSchema.partial().extend({ active: z.boolean().optional() }), b);
    const u = await owned(await db.query.users.findFirst({ where: eq(schema.users.id, id) }) as any, sid, 'Staff');
    const { password, ...rest } = d;
    const patch: Record<string, unknown> = { ...rest };
    if (rest.phone) patch.phone = normalizePhone(rest.phone);
    if (password) patch.passwordHash = await bcrypt.hash(password, 10);
    await db.update(schema.users).set(patch).where(eq(schema.users.id, u.id));
    return { ok: true };
  }

  @Post(':id/reset-password') @Roles(...MANAGERS)
  async reset(@SchoolId() sid: string, @Param('id') id: string) {
    const u = await owned(await db.query.users.findFirst({ where: eq(schema.users.id, id) }) as any, sid, 'User');
    const password = randomPin(8);
    await db.update(schema.users).set({ passwordHash: await bcrypt.hash(password, 10) }).where(eq(schema.users.id, u.id));
    if (u.phone) await this.msg.send(sid, 'SMS', [u.phone], `Your new Kilelo password is ${password}`);
    return { tempPassword: password };
  }

  // teacher ↔ subject ↔ stream assignments
  @Get('assignments')
  assignments(@SchoolId() sid: string, @Query('teacherId') teacherId?: string) {
    return db.query.teacherSubjects.findMany({
      where: teacherId
        ? and(eq(schema.teacherSubjects.schoolId, sid), eq(schema.teacherSubjects.teacherId, teacherId))
        : eq(schema.teacherSubjects.schoolId, sid),
      with: { subject: true, stream: { with: { class: true } }, teacher: { columns: { id: true, name: true, initials: true } } },
    });
  }

  @Post('assignments') @Roles(...MANAGERS)
  async assign(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ teacherId: uuid, subjectId: uuid, streamId: uuid }), b);
    const [row] = await db.insert(schema.teacherSubjects).values({ schoolId: sid, ...d })
      .onConflictDoUpdate({ target: [schema.teacherSubjects.subjectId, schema.teacherSubjects.streamId], set: { teacherId: d.teacherId } })
      .returning();
    return row;
  }

  @Delete('assignments/:id') @Roles(...MANAGERS)
  async unassign(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.teacherSubjects).where(and(eq(schema.teacherSubjects.id, id), eq(schema.teacherSubjects.schoolId, sid)));
    return { ok: true };
  }
}

// ───────────────────────── Terms, classes, streams, subjects, topics ─────────────────────────
@Controller('academics')
export class AcademicsController {
  @Get('terms')
  terms(@SchoolId() sid: string) {
    return db.select().from(schema.terms).where(eq(schema.terms.schoolId, sid)).orderBy(asc(schema.terms.year), asc(schema.terms.number));
  }

  @Post('terms') @Roles(...MANAGERS)
  async createTerm(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({
      year: z.number().int(), number: z.number().int().min(1).max(3), startDate: z.string(), endDate: z.string(),
      nextTermOpens: z.string().optional(), current: z.boolean().default(false),
    }), b);
    if (d.current) await db.update(schema.terms).set({ current: false }).where(eq(schema.terms.schoolId, sid));
    const [t] = await db.insert(schema.terms).values({ schoolId: sid, ...d }).returning();
    return t;
  }

  @Patch('terms/:id') @Roles(...MANAGERS)
  async updateTerm(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ startDate: z.string(), endDate: z.string(), nextTermOpens: z.string(), current: z.boolean() }).partial(), b);
    if (d.current) await db.update(schema.terms).set({ current: false }).where(eq(schema.terms.schoolId, sid));
    await db.update(schema.terms).set(d).where(and(eq(schema.terms.id, id), eq(schema.terms.schoolId, sid)));
    return { ok: true };
  }

  @Get('classes')
  classes(@SchoolId() sid: string) {
    return db.query.classes.findMany({
      where: eq(schema.classes.schoolId, sid),
      orderBy: [asc(schema.classes.curriculum), asc(schema.classes.level)],
      with: { streams: { with: { classTeacher: { columns: { id: true, name: true } } } } },
    });
  }

  @Post('classes') @Roles(...MANAGERS)
  async createClass(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({
      name: z.string().min(2), level: z.number().int(), curriculum: z.enum(['EIGHT_FOUR_FOUR', 'CBC']),
      streams: z.array(z.string()).default(['A']),
    }), b);
    const [c] = await db.insert(schema.classes).values({ schoolId: sid, name: d.name, level: d.level, curriculum: d.curriculum }).returning();
    if (d.streams.length) await db.insert(schema.streams).values(d.streams.map((name) => ({ schoolId: sid, classId: c.id, name })));
    return c;
  }

  @Delete('classes/:id') @Roles(...MANAGERS)
  async deleteClass(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.classes).where(and(eq(schema.classes.id, id), eq(schema.classes.schoolId, sid)));
    return { ok: true };
  }

  @Post('streams') @Roles(...MANAGERS)
  async createStream(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ classId: uuid, name: z.string().min(1), classTeacherId: uuid.optional() }), b);
    const [s] = await db.insert(schema.streams).values({ schoolId: sid, ...d }).returning();
    return s;
  }

  @Patch('streams/:id') @Roles(...MANAGERS)
  async updateStream(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ name: z.string(), classTeacherId: uuid.nullable() }).partial(), b);
    await db.update(schema.streams).set(d).where(and(eq(schema.streams.id, id), eq(schema.streams.schoolId, sid)));
    return { ok: true };
  }

  @Delete('streams/:id') @Roles(...MANAGERS)
  async deleteStream(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.streams).where(and(eq(schema.streams.id, id), eq(schema.streams.schoolId, sid)));
    return { ok: true };
  }

  @Get('subjects')
  subjects(@SchoolId() sid: string, @Query('curriculum') curriculum?: 'CBC' | 'EIGHT_FOUR_FOUR') {
    return db.query.subjects.findMany({
      where: curriculum ? and(eq(schema.subjects.schoolId, sid), eq(schema.subjects.curriculum, curriculum)) : eq(schema.subjects.schoolId, sid),
      orderBy: [asc(schema.subjects.curriculum), asc(schema.subjects.name)],
      with: { topics: { orderBy: [asc(schema.topics.order)] } },
    });
  }

  @Post('subjects') @Roles(...MANAGERS)
  async createSubject(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({
      name: z.string().min(2), code: z.string().min(2).max(6), curriculum: z.enum(['EIGHT_FOUR_FOUR', 'CBC']), compulsory: z.boolean().default(false),
    }), b);
    const [s] = await db.insert(schema.subjects).values({ schoolId: sid, ...d, code: d.code.toUpperCase() }).returning();
    return s;
  }

  @Delete('subjects/:id') @Roles(...MANAGERS)
  async deleteSubject(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.subjects).where(and(eq(schema.subjects.id, id), eq(schema.subjects.schoolId, sid)));
    return { ok: true };
  }

  @Post('topics') @Roles(...STAFF)
  async createTopic(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ subjectId: uuid, name: z.string().min(2), classLevel: z.number().int().optional(), order: z.number().int().default(0) }), b);
    await owned(await db.query.subjects.findFirst({ where: eq(schema.subjects.id, d.subjectId) }), sid, 'Subject');
    const [t] = await db.insert(schema.topics).values(d).returning();
    return t;
  }

  @Delete('topics/:id') @Roles(...STAFF)
  async deleteTopic(@SchoolId() sid: string, @Param('id') id: string) {
    const t = await db.query.topics.findFirst({ where: eq(schema.topics.id, id), with: { subject: true } });
    if (t?.subject.schoolId !== sid) throw new BadRequestException('Topic not found');
    await db.delete(schema.topics).where(eq(schema.topics.id, id));
    return { ok: true };
  }

  @Get('grading')
  grading(@SchoolId() sid: string) {
    return db.select().from(schema.gradingScales).where(eq(schema.gradingScales.schoolId, sid));
  }

  @Put('grading/:id') @Roles(...MANAGERS)
  async updateGrading(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({
      bands: z.array(z.object({ min: z.number(), max: z.number(), grade: z.string(), points: z.number(), remark: z.string() })).min(2),
    }), b);
    await db.update(schema.gradingScales).set({ bands: d.bands }).where(and(eq(schema.gradingScales.id, id), eq(schema.gradingScales.schoolId, sid)));
    return { ok: true };
  }
}

@Module({ controllers: [SchoolController, StaffController, AcademicsController] })
export class SchoolModule {}
