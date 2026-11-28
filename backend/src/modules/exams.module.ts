import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { and, asc, desc, eq, inArray, SQL } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, MANAGERS, Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { CBC_LEVELS } from '../common/grading';
import { currentTerm } from '../common/finance';
import { AnalyticsModule, AnalyticsService } from './analytics.module';
import { MessagingService } from './messaging.module';

const uuid = z.string().uuid();
export const MarkEntry = z.object({ studentId: uuid, score: z.number().min(0).nullable(), absent: z.boolean().default(false) });

@Injectable()
export class ExamsService {
  constructor(private analytics: AnalyticsService, private msg: MessagingService) {}

  /** Teachers may only enter marks for subjects/streams assigned to them (admins/principals for all). */
  async assertCanEnter(user: AuthUser, schoolId: string, subjectId: string, studentIds: string[]) {
    if (user.role !== 'TEACHER') return;
    const assigned = await db.select().from(schema.teacherSubjects)
      .where(and(eq(schema.teacherSubjects.schoolId, schoolId), eq(schema.teacherSubjects.teacherId, user.sub), eq(schema.teacherSubjects.subjectId, subjectId)));
    const streamIds = new Set(assigned.map((a) => a.streamId));
    if (!studentIds.length) return;
    const sts = await db.select({ id: schema.students.id, streamId: schema.students.streamId }).from(schema.students).where(inArray(schema.students.id, studentIds));
    if (sts.some((s) => !s.streamId || !streamIds.has(s.streamId))) {
      throw new ForbiddenException('You are not assigned this subject for one or more of these students');
    }
  }

  async saveMarks(user: AuthUser, schoolId: string, examId: string, subjectId: string, entries: z.infer<typeof MarkEntry>[], clientIds?: (string | undefined)[]) {
    const exam = await db.query.exams.findFirst({ where: and(eq(schema.exams.id, examId), eq(schema.exams.schoolId, schoolId)) });
    if (!exam) throw new NotFoundException('Exam not found');
    if (exam.published && user.role === 'TEACHER') throw new ForbiddenException('Exam is published — ask the admin to unpublish it first');
    const bad = entries.find((e) => e.score !== null && e.score > exam.outOf);
    if (bad) throw new BadRequestException(`Score ${bad.score} is above the maximum of ${exam.outOf}`);
    await this.assertCanEnter(user, schoolId, subjectId, entries.map((e) => e.studentId));
    let saved = 0;
    for (const [i, e] of entries.entries()) {
      const absent = e.absent || e.score === null;
      await db.insert(schema.marks).values({
        schoolId, examId, subjectId, studentId: e.studentId, score: absent ? null : e.score, absent, teacherId: user.sub, clientId: clientIds?.[i],
      }).onConflictDoUpdate({
        target: [schema.marks.examId, schema.marks.studentId, schema.marks.subjectId],
        set: { score: absent ? null : e.score, absent, teacherId: user.sub, updatedAt: new Date() },
      });
      saved++;
    }
    return { saved };
  }

  /** SMS each guardian their child's results. */
  async sendResults(schoolId: string, examId: string, channel: 'SMS' | 'WHATSAPP', streamId?: string, sentBy?: string) {
    const a = await this.analytics.examAnalysis(schoolId, examId, streamId);
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, schoolId) });
    let sent = 0;
    for (const s of a.students) {
      const phones = await this.msg.guardianPhones(s.studentId);
      if (!phones.length) continue;
      const subj = s.subjects.filter((x) => !x.absent).map((x) => `${x.code} ${x.score}${x.grade}`).join(', ');
      const dev = s.deviation === null ? '' : ` Dev ${s.deviation > 0 ? '+' : ''}${s.deviation}.`;
      const body = `${school?.name}: ${s.name} (${s.admNo}) ${a.exam.name}: ${subj}. Mean ${s.meanGrade} (${s.meanPoints} pts). ` +
        `Pos ${s.streamPosition}/${s.streamSize} stream, ${s.classPosition}/${s.classSize} overall.${dev}`;
      const r = await this.msg.send(schoolId, channel, phones, body, sentBy);
      sent += r.sent;
    }
    return { students: a.students.length, sent };
  }
}

@Controller('exams')
@Roles(...STAFF)
export class ExamsController {
  constructor(private svc: ExamsService) {}

  @Get()
  async list(@SchoolId() sid: string, @Query('termId') termId?: string, @Query('classId') classId?: string) {
    const conds: SQL[] = [eq(schema.exams.schoolId, sid)];
    if (termId) conds.push(eq(schema.exams.termId, termId));
    if (classId) conds.push(eq(schema.exams.classId, classId));
    return db.query.exams.findMany({ where: and(...conds), orderBy: [desc(schema.exams.createdAt)], with: { class: true, term: true } });
  }

  @Post() @Roles(...MANAGERS)
  async create(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({
      name: z.string().min(2), classId: uuid, termId: uuid.optional(), type: z.enum(['CAT', 'OPENER', 'MIDTERM', 'ENDTERM', 'MOCK']).default('ENDTERM'),
      outOf: z.number().int().min(1).max(1000).default(100), classIds: z.array(uuid).optional(),
    }), b);
    const termId = d.termId ?? (await currentTerm(sid))?.id;
    if (!termId) throw new BadRequestException('Create a term first');
    const classIds = d.classIds?.length ? d.classIds : [d.classId];
    const rows = await db.insert(schema.exams).values(classIds.map((classId) => ({ schoolId: sid, termId, classId, name: d.name, type: d.type, outOf: d.outOf }))).returning();
    return rows.length === 1 ? rows[0] : rows;
  }

  @Patch(':id') @Roles(...MANAGERS)
  async update(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ name: z.string(), type: z.string(), outOf: z.number().int(), published: z.boolean() }).partial(), b);
    await db.update(schema.exams).set(d).where(and(eq(schema.exams.id, id), eq(schema.exams.schoolId, sid)));
    return { ok: true };
  }

  @Delete(':id') @Roles(...MANAGERS)
  async remove(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.exams).where(and(eq(schema.exams.id, id), eq(schema.exams.schoolId, sid)));
    return { ok: true };
  }

  /** Mark sheet for entry: students of a stream with any existing marks for the subject. */
  @Get(':id/marksheet')
  async marksheet(@SchoolId() sid: string, @Param('id') id: string, @Query('streamId') streamId: string, @Query('subjectId') subjectId: string) {
    const exam = await db.query.exams.findFirst({ where: and(eq(schema.exams.id, id), eq(schema.exams.schoolId, sid)) });
    if (!exam) throw new NotFoundException('Exam not found');
    if (!streamId || !subjectId) throw new BadRequestException('streamId and subjectId are required');
    const students = await db.select().from(schema.students)
      .where(and(eq(schema.students.schoolId, sid), eq(schema.students.streamId, streamId), eq(schema.students.status, 'ACTIVE')))
      .orderBy(asc(schema.students.admNo));
    const existing = students.length ? await db.select().from(schema.marks)
      .where(and(eq(schema.marks.examId, id), eq(schema.marks.subjectId, subjectId), inArray(schema.marks.studentId, students.map((s) => s.id)))) : [];
    return {
      exam,
      rows: students.map((s) => {
        const m = existing.find((x) => x.studentId === s.id);
        return { studentId: s.id, admNo: s.admNo, name: `${s.firstName} ${s.lastName}`, score: m?.score ?? null, absent: m?.absent ?? false, entered: !!m };
      }),
    };
  }

  @Post(':id/marks')
  async marks(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ subjectId: uuid, entries: z.array(MarkEntry).min(1).max(2000) }), b);
    return this.svc.saveMarks(u, sid, id, d.subjectId, d.entries);
  }

  /** Which subject/stream sheets are complete — helps the admin chase teachers. */
  @Get(':id/progress')
  async progress(@SchoolId() sid: string, @Param('id') id: string) {
    const exam = await db.query.exams.findFirst({ where: and(eq(schema.exams.id, id), eq(schema.exams.schoolId, sid)), with: { class: true } });
    if (!exam) throw new NotFoundException('Exam not found');
    const streams = await db.select().from(schema.streams).where(eq(schema.streams.classId, exam.classId));
    const subjects = await db.select().from(schema.subjects).where(and(eq(schema.subjects.schoolId, sid), eq(schema.subjects.curriculum, exam.class.curriculum)));
    const students = await db.select({ id: schema.students.id, streamId: schema.students.streamId }).from(schema.students)
      .where(and(eq(schema.students.schoolId, sid), eq(schema.students.status, 'ACTIVE'), inArray(schema.students.streamId, streams.map((s) => s.id).concat(['00000000-0000-0000-0000-000000000000']))));
    const ms = await db.select({ subjectId: schema.marks.subjectId, studentId: schema.marks.studentId }).from(schema.marks).where(eq(schema.marks.examId, id));
    const teach = await db.query.teacherSubjects.findMany({ where: eq(schema.teacherSubjects.schoolId, sid), with: { teacher: { columns: { name: true } } } });
    return streams.map((st) => {
      const ids = new Set(students.filter((s) => s.streamId === st.id).map((s) => s.id));
      return {
        streamId: st.id, stream: st.name, students: ids.size,
        subjects: subjects.map((sub) => ({
          subjectId: sub.id, code: sub.code,
          entered: ms.filter((m) => m.subjectId === sub.id && ids.has(m.studentId)).length,
          teacher: teach.find((t) => t.subjectId === sub.id && t.streamId === st.id)?.teacher.name ?? null,
        })),
      };
    });
  }

  @Post(':id/publish') @Roles(...MANAGERS)
  async publish(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ notifyParents: z.boolean().default(false), channel: z.enum(['SMS', 'WHATSAPP']).default('SMS') }), b ?? {});
    await db.update(schema.exams).set({ published: true }).where(and(eq(schema.exams.id, id), eq(schema.exams.schoolId, sid)));
    const notified = d.notifyParents ? await this.svc.sendResults(sid, id, d.channel, undefined, u.sub) : null;
    return { published: true, notified };
  }

  @Post(':id/send-results') @Roles(...MANAGERS)
  async sendResults(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ streamId: uuid.optional(), channel: z.enum(['SMS', 'WHATSAPP']).default('SMS') }), b ?? {});
    return this.svc.sendResults(sid, id, d.channel, d.streamId, u.sub);
  }
}

// ───────────────────────── CBC competency assessments ─────────────────────────
@Controller('cbc')
@Roles(...STAFF)
export class CbcController {
  constructor(private svc: ExamsService) {}

  @Get('levels')
  levels() { return CBC_LEVELS; }

  @Get('assessments')
  async list(@SchoolId() sid: string, @Query('termId') termId: string, @Query('streamId') streamId?: string, @Query('subjectId') subjectId?: string, @Query('studentId') studentId?: string) {
    const conds: SQL[] = [eq(schema.cbcAssessments.schoolId, sid)];
    if (termId) conds.push(eq(schema.cbcAssessments.termId, termId));
    if (subjectId) conds.push(eq(schema.cbcAssessments.subjectId, subjectId));
    if (studentId) conds.push(eq(schema.cbcAssessments.studentId, studentId));
    if (streamId) conds.push(eq(schema.students.streamId, streamId));
    const rows = await db.select({ a: schema.cbcAssessments, topic: schema.topics.name, subject: schema.subjects.code, admNo: schema.students.admNo })
      .from(schema.cbcAssessments)
      .innerJoin(schema.students, eq(schema.students.id, schema.cbcAssessments.studentId))
      .innerJoin(schema.subjects, eq(schema.subjects.id, schema.cbcAssessments.subjectId))
      .leftJoin(schema.topics, eq(schema.topics.id, schema.cbcAssessments.topicId))
      .where(and(...conds)).orderBy(desc(schema.cbcAssessments.createdAt));
    return rows.map((r) => ({ ...r.a, topic: r.topic, subject: r.subject, admNo: r.admNo }));
  }

  @Post('assessments')
  async save(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({
      termId: uuid.optional(), subjectId: uuid, topicId: uuid.optional(),
      entries: z.array(z.object({ studentId: uuid, level: z.enum(['EE1', 'EE2', 'ME1', 'ME2', 'AE1', 'AE2', 'BE1', 'BE2']), comment: z.string().max(300).optional() })).min(1),
    }), b);
    const termId = d.termId ?? (await currentTerm(sid))?.id;
    if (!termId) throw new BadRequestException('No current term');
    await this.svc.assertCanEnter(u, sid, d.subjectId, d.entries.map((e) => e.studentId));
    const rows = await db.insert(schema.cbcAssessments).values(d.entries.map((e) => ({
      schoolId: sid, termId, subjectId: d.subjectId, topicId: d.topicId, studentId: e.studentId, level: e.level,
      points: CBC_LEVELS.find((l) => l.level === e.level)!.points, comment: e.comment, teacherId: u.sub,
    }))).returning();
    return { saved: rows.length };
  }
}

@Module({ imports: [AnalyticsModule], providers: [ExamsService], controllers: [ExamsController, CbcController], exports: [ExamsService] })
export class ExamsModule {}
