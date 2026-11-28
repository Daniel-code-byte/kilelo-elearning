import { BadRequestException, Body, Controller, Delete, Get, Headers, Module, Param, Post, Query, UnauthorizedException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { and, asc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, MANAGERS, Public, Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { assertStudentAccess } from '../common/access';
import { todayKE } from '../common/phone';
import { MessagingService } from './messaging.module';

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
type Status = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';

export async function upsertAttendance(schoolId: string, rows: { studentId: string; date: string; status: Status; source?: string; timeIn?: Date; markedById?: string; clientId?: string }[]) {
  for (const r of rows) {
    await db.insert(schema.attendance).values({ schoolId, ...r, source: r.source ?? 'MANUAL' })
      .onConflictDoUpdate({
        target: [schema.attendance.studentId, schema.attendance.date],
        set: { status: r.status, source: r.source ?? 'MANUAL', timeIn: r.timeIn, markedById: r.markedById, updatedAt: new Date() },
      });
  }
  return rows.length;
}

@Controller('attendance')
export class AttendanceController {
  constructor(private msg: MessagingService) {}

  /** Register for a stream on a date. */
  @Get() @Roles(...STAFF)
  async register(@SchoolId() sid: string, @Query('streamId') streamId: string, @Query('date') date: string) {
    const d = parse(z.object({ streamId: uuid, date: day }), { streamId, date });
    const sts = await db.select().from(schema.students)
      .where(and(eq(schema.students.schoolId, sid), eq(schema.students.streamId, d.streamId), eq(schema.students.status, 'ACTIVE')))
      .orderBy(asc(schema.students.admNo));
    const att = sts.length ? await db.select().from(schema.attendance)
      .where(and(eq(schema.attendance.date, d.date), inArray(schema.attendance.studentId, sts.map((s) => s.id)))) : [];
    return sts.map((s) => {
      const a = att.find((x) => x.studentId === s.id);
      return { studentId: s.id, admNo: s.admNo, name: `${s.firstName} ${s.lastName}`, status: a?.status ?? null, source: a?.source ?? null, timeIn: a?.timeIn ?? null };
    });
  }

  @Post() @Roles(...STAFF)
  async mark(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({
      date: day, notifyAbsent: z.boolean().default(false),
      entries: z.array(z.object({ studentId: uuid, status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']) })).min(1),
    }), b);
    const ids = d.entries.map((e) => e.studentId);
    const valid = await db.select({ id: schema.students.id }).from(schema.students).where(and(eq(schema.students.schoolId, sid), inArray(schema.students.id, ids)));
    if (valid.length !== new Set(ids).size) throw new BadRequestException('Unknown student in list');
    await upsertAttendance(sid, d.entries.map((e) => ({ ...e, date: d.date, markedById: u.sub })));

    let notified = 0;
    if (d.notifyAbsent) {
      const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, sid) });
      const absent = d.entries.filter((e) => e.status === 'ABSENT');
      const sts = absent.length ? await db.select().from(schema.students).where(inArray(schema.students.id, absent.map((a) => a.studentId))) : [];
      for (const s of sts) {
        const phones = await this.msg.guardianPhones(s.id);
        if (phones.length) {
          await this.msg.send(sid, 'SMS', phones, `${school?.name}: ${s.firstName} ${s.lastName} (${s.admNo}) was marked ABSENT on ${d.date}. Please contact the school.`, u.sub);
          notified++;
        }
      }
    }
    return { saved: d.entries.length, notified };
  }

  /** Attendance rates per student between two dates. */
  @Get('summary') @Roles(...STAFF)
  async summary(@SchoolId() sid: string, @Query('from') from: string, @Query('to') to: string, @Query('streamId') streamId?: string) {
    const d = parse(z.object({ from: day, to: day }), { from, to });
    const conds = [eq(schema.attendance.schoolId, sid), gte(schema.attendance.date, d.from), lte(schema.attendance.date, d.to)];
    if (streamId) conds.push(eq(schema.students.streamId, streamId));
    const rows = await db.select({
      studentId: schema.attendance.studentId, admNo: schema.students.admNo,
      name: sql<string>`${schema.students.firstName} || ' ' || ${schema.students.lastName}`,
      days: sql<number>`count(*)::int`,
      present: sql<number>`count(*) filter (where ${schema.attendance.status} = 'PRESENT')::int`,
      late: sql<number>`count(*) filter (where ${schema.attendance.status} = 'LATE')::int`,
      absent: sql<number>`count(*) filter (where ${schema.attendance.status} = 'ABSENT')::int`,
      excused: sql<number>`count(*) filter (where ${schema.attendance.status} = 'EXCUSED')::int`,
    }).from(schema.attendance).innerJoin(schema.students, eq(schema.students.id, schema.attendance.studentId))
      .where(and(...conds)).groupBy(schema.attendance.studentId, schema.students.admNo, schema.students.firstName, schema.students.lastName)
      .orderBy(asc(schema.students.admNo));
    return rows.map((r) => ({ ...r, rate: r.days ? Math.round(((r.present + r.late) / r.days) * 1000) / 10 : 0 }));
  }

  /** Daily trend across the school. */
  @Get('trend') @Roles(...STAFF)
  async trend(@SchoolId() sid: string, @Query('days') days = '30') {
    const since = todayKE(-Number(days));
    return db.select({
      date: schema.attendance.date,
      marked: sql<number>`count(*)::int`,
      present: sql<number>`count(*) filter (where ${schema.attendance.status} in ('PRESENT','LATE'))::int`,
    }).from(schema.attendance).where(and(eq(schema.attendance.schoolId, sid), gte(schema.attendance.date, since)))
      .groupBy(schema.attendance.date).orderBy(asc(schema.attendance.date));
  }

  @Get('student/:id')
  async student(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await assertStudentAccess(u, id);
    return db.select().from(schema.attendance).where(eq(schema.attendance.studentId, id)).orderBy(asc(schema.attendance.date));
  }

  // ───── Biometric devices (ZKTeco K40 etc. via a small bridge on the school PC) ─────
  @Get('devices') @Roles(...MANAGERS)
  devices(@SchoolId() sid: string) {
    return db.select().from(schema.devices).where(eq(schema.devices.schoolId, sid));
  }

  @Post('devices') @Roles(...MANAGERS)
  async addDevice(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ name: z.string().min(2), serial: z.string().min(3) }), b);
    const [row] = await db.insert(schema.devices).values({ schoolId: sid, ...d, apiKey: randomBytes(24).toString('hex') }).returning();
    return row;
  }

  @Delete('devices/:id') @Roles(...MANAGERS)
  async removeDevice(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.devices).where(and(eq(schema.devices.id, id), eq(schema.devices.schoolId, sid)));
    return { ok: true };
  }

  /**
   * Devices push punches here with header `x-device-key`.
   * Body: { records: [{ pin: "1234" | admNo, timestamp: "2026-11-28T07:42:00+03:00" }] }
   * pin matches student.biometricPin, falling back to admission number.
   */
  @Public() @Post('device/push')
  async push(@Headers('x-device-key') key: string, @Body() b: unknown) {
    if (!key) throw new UnauthorizedException('Missing device key');
    const dev = await db.query.devices.findFirst({ where: eq(schema.devices.apiKey, key) });
    if (!dev) throw new UnauthorizedException('Unknown device');
    const d = parse(z.object({ records: z.array(z.object({ pin: z.string(), timestamp: z.string() })).max(5000) }), b);
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, dev.schoolId) });
    const [lh, lm] = (school?.lateAfter ?? '08:00').split(':').map(Number);
    const pins = [...new Set(d.records.map((r) => r.pin))];
    const sts = pins.length ? await db.select().from(schema.students)
      .where(and(eq(schema.students.schoolId, dev.schoolId), or(inArray(schema.students.biometricPin, pins), inArray(schema.students.admNo, pins)))) : [];
    const rows: Parameters<typeof upsertAttendance>[1] = [];
    const seen = new Set<string>();
    // earliest punch of the day counts
    for (const r of [...d.records].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
      const st = sts.find((s) => s.biometricPin === r.pin) ?? sts.find((s) => s.admNo === r.pin);
      if (!st) continue;
      const t = new Date(r.timestamp);
      if (isNaN(t.getTime())) continue;
      // local (EAT) date & time
      const local = new Date(t.getTime() + 3 * 3600e3);
      const date = local.toISOString().slice(0, 10);
      const k = `${st.id}:${date}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const late = local.getUTCHours() * 60 + local.getUTCMinutes() > lh * 60 + lm;
      rows.push({ studentId: st.id, date, status: late ? 'LATE' : 'PRESENT', source: 'BIOMETRIC', timeIn: t });
    }
    await upsertAttendance(dev.schoolId, rows);
    await db.update(schema.devices).set({ lastSeen: new Date() }).where(eq(schema.devices.id, dev.id));
    const unmatched = d.records.filter((r) => !sts.some((s) => s.biometricPin === r.pin || s.admNo === r.pin)).length;
    return { received: d.records.length, saved: rows.length, unmatched };
  }
}

@Module({ controllers: [AttendanceController] })
export class AttendanceModule {}
