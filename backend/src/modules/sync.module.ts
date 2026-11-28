import { Body, Controller, Get, Module, Post, Query } from '@nestjs/common';
import { and, eq, gt, inArray } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { currentTerm } from '../common/finance';
import { ExamsModule, ExamsService } from './exams.module';
import { upsertAttendance } from './attendance.module';

/**
 * Offline-first sync for the mobile app.
 * pull: reference data changed since a timestamp.  push: queued marks & attendance (last-write-wins on updatedAt).
 */
@Controller('sync')
@Roles(...STAFF)
export class SyncController {
  constructor(private exams: ExamsService) {}

  @Get('pull')
  async pull(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Query('since') since?: string) {
    const after = since ? new Date(since) : new Date(0);
    const term = await currentTerm(sid);
    const [school, classes, streams, subjects, students, exams, assignments] = await Promise.all([
      db.query.schools.findFirst({ where: eq(schema.schools.id, sid), columns: { id: true, name: true, code: true, lateAfter: true } }),
      db.select().from(schema.classes).where(eq(schema.classes.schoolId, sid)),
      db.select().from(schema.streams).where(eq(schema.streams.schoolId, sid)),
      db.select().from(schema.subjects).where(eq(schema.subjects.schoolId, sid)),
      db.select({
        id: schema.students.id, admNo: schema.students.admNo, firstName: schema.students.firstName, lastName: schema.students.lastName,
        streamId: schema.students.streamId, status: schema.students.status, updatedAt: schema.students.updatedAt,
      }).from(schema.students).where(and(eq(schema.students.schoolId, sid), gt(schema.students.updatedAt, after))),
      term ? db.select().from(schema.exams).where(and(eq(schema.exams.schoolId, sid), eq(schema.exams.termId, term.id))) : Promise.resolve([]),
      db.select().from(schema.teacherSubjects).where(and(eq(schema.teacherSubjects.schoolId, sid), eq(schema.teacherSubjects.teacherId, u.sub))),
    ]);
    return { serverTime: new Date().toISOString(), school, term, classes, streams, subjects, students, exams, assignments };
  }

  @Post('push')
  async push(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({
      marks: z.array(z.object({
        clientId: z.string(), examId: z.string().uuid(), subjectId: z.string().uuid(), studentId: z.string().uuid(),
        score: z.number().nullable(), absent: z.boolean().default(false), updatedAt: z.string(),
      })).default([]),
      attendance: z.array(z.object({
        clientId: z.string(), studentId: z.string().uuid(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        status: z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']), updatedAt: z.string(),
      })).default([]),
    }), b);

    const applied: string[] = [];
    const skipped: string[] = [];
    const errors: { clientId: string; error: string }[] = [];

    // marks — group by exam+subject so permission checks run once per sheet
    const groups = new Map<string, typeof d.marks>();
    for (const m of d.marks) groups.set(`${m.examId}|${m.subjectId}`, [...(groups.get(`${m.examId}|${m.subjectId}`) ?? []), m]);
    for (const [k, list] of groups) {
      const [examId, subjectId] = k.split('|');
      const existing = await db.select().from(schema.marks)
        .where(and(eq(schema.marks.examId, examId), eq(schema.marks.subjectId, subjectId), inArray(schema.marks.studentId, list.map((m) => m.studentId))));
      const fresh = list.filter((m) => {
        const e = existing.find((x) => x.studentId === m.studentId);
        if (e && e.updatedAt > new Date(m.updatedAt)) { skipped.push(m.clientId); return false; }
        return true;
      });
      if (!fresh.length) continue;
      try {
        await this.exams.saveMarks(u, sid, examId, subjectId, fresh.map((m) => ({ studentId: m.studentId, score: m.score, absent: m.absent })), fresh.map((m) => m.clientId));
        applied.push(...fresh.map((m) => m.clientId));
      } catch (e: any) {
        fresh.forEach((m) => errors.push({ clientId: m.clientId, error: e?.message ?? 'Failed' }));
      }
    }

    // attendance
    if (d.attendance.length) {
      const valid = new Set((await db.select({ id: schema.students.id }).from(schema.students)
        .where(and(eq(schema.students.schoolId, sid), inArray(schema.students.id, d.attendance.map((a) => a.studentId))))).map((s) => s.id));
      const existing = await db.select().from(schema.attendance).where(inArray(schema.attendance.studentId, [...valid].concat(['00000000-0000-0000-0000-000000000000'])));
      const rows = [];
      for (const a of d.attendance) {
        if (!valid.has(a.studentId)) { errors.push({ clientId: a.clientId, error: 'Unknown student' }); continue; }
        const e = existing.find((x) => x.studentId === a.studentId && x.date === a.date);
        if (e && e.updatedAt > new Date(a.updatedAt)) { skipped.push(a.clientId); continue; }
        rows.push({ studentId: a.studentId, date: a.date, status: a.status, source: 'APP', markedById: u.sub, clientId: a.clientId });
        applied.push(a.clientId);
      }
      await upsertAttendance(sid, rows);
    }
    return { applied, skipped, errors, serverTime: new Date().toISOString() };
  }
}

@Module({ imports: [ExamsModule], controllers: [SyncController] })
export class SyncModule {}
