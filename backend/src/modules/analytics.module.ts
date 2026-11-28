import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import type { GradeBand } from '../db/schema';
import { AuthUser, CurrentUser, Roles, SchoolId, STAFF } from '../common/auth';
import { CBC_BANDS, KCSE_BANDS, gradeFor, gradeForPoints, meanPoints, rank, round } from '../common/grading';
import { balances, currentTerm } from '../common/finance';
import { assertStudentAccess } from '../common/access';
import { todayKE } from '../common/phone';

export type SubjectResult = {
  subjectId: string; code: string; name: string; score: number | null; percent: number | null;
  grade: string; points: number; remark: string; absent: boolean; teacher?: string | null; subjectPosition?: number;
};
export type StudentResult = {
  studentId: string; admNo: string; name: string; gender: string | null; streamId: string | null; stream: string | null;
  subjects: SubjectResult[]; total: number; average: number; meanPoints: number; meanGrade: string; remark: string;
  classPosition: number; streamPosition: number; classSize: number; streamSize: number;
  previousMeanPoints: number | null; deviation: number | null;
};

@Injectable()
export class AnalyticsService {
  async bands(schoolId: string, curriculum: 'CBC' | 'EIGHT_FOUR_FOUR'): Promise<GradeBand[]> {
    const g = await db.query.gradingScales.findFirst({
      where: and(eq(schema.gradingScales.schoolId, schoolId), eq(schema.gradingScales.curriculum, curriculum), eq(schema.gradingScales.isDefault, true)),
    });
    return g?.bands ?? (curriculum === 'CBC' ? CBC_BANDS : KCSE_BANDS);
  }

  /** Computes per-student results for an exam without the heavier subject/stream breakdowns. */
  async computeResults(schoolId: string, examId: string, withPrevious = true) {
    const exam = await db.query.exams.findFirst({ where: and(eq(schema.exams.id, examId), eq(schema.exams.schoolId, schoolId)), with: { class: true, term: true } });
    if (!exam) throw new NotFoundException('Exam not found');
    const bands = await this.bands(schoolId, exam.class.curriculum);
    const best = exam.class.curriculum === 'CBC' ? 99 : 7;

    const rows = await db.select({
      mark: schema.marks, subject: schema.subjects, student: schema.students, stream: schema.streams.name,
    }).from(schema.marks)
      .innerJoin(schema.subjects, eq(schema.subjects.id, schema.marks.subjectId))
      .innerJoin(schema.students, eq(schema.students.id, schema.marks.studentId))
      .leftJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
      .where(eq(schema.marks.examId, examId));

    // who taught each subject in each stream (for report forms and subject analysis)
    const teach = await db.select({ subjectId: schema.teacherSubjects.subjectId, streamId: schema.teacherSubjects.streamId, name: schema.users.name, initials: schema.users.initials })
      .from(schema.teacherSubjects).innerJoin(schema.users, eq(schema.users.id, schema.teacherSubjects.teacherId))
      .where(eq(schema.teacherSubjects.schoolId, schoolId));
    const teacherOf = (subjectId: string, streamId: string | null) => {
      const t = teach.find((x) => x.subjectId === subjectId && x.streamId === streamId);
      return t ? (t.initials || t.name) : null;
    };

    const byStudent = new Map<string, StudentResult>();
    const subjectsSeen = new Map<string, { id: string; code: string; name: string }>();
    for (const r of rows) {
      subjectsSeen.set(r.subject.id, { id: r.subject.id, code: r.subject.code, name: r.subject.name });
      let s = byStudent.get(r.student.id);
      if (!s) {
        s = {
          studentId: r.student.id, admNo: r.student.admNo, name: `${r.student.firstName} ${r.student.lastName}`, gender: r.student.gender,
          streamId: r.student.streamId, stream: r.stream, subjects: [], total: 0, average: 0, meanPoints: 0, meanGrade: '-', remark: '',
          classPosition: 0, streamPosition: 0, classSize: 0, streamSize: 0, previousMeanPoints: null, deviation: null,
        };
        byStudent.set(r.student.id, s);
      }
      const absent = r.mark.absent || r.mark.score === null;
      const percent = absent ? null : round((r.mark.score! / exam.outOf) * 100, 2);
      const band = percent === null ? null : gradeFor(percent, bands);
      s.subjects.push({
        subjectId: r.subject.id, code: r.subject.code, name: r.subject.name, score: r.mark.score, percent,
        grade: band?.grade ?? 'X', points: band?.points ?? 0, remark: band?.remark ?? 'Absent', absent,
        teacher: teacherOf(r.subject.id, r.student.streamId),
      });
    }

    const students = [...byStudent.values()];
    for (const s of students) {
      s.subjects.sort((a, b) => a.code.localeCompare(b.code));
      const sat = s.subjects.filter((x) => !x.absent);
      s.total = round(sat.reduce((t, x) => t + (x.score ?? 0), 0), 2);
      s.average = sat.length ? round(sat.reduce((t, x) => t + (x.percent ?? 0), 0) / sat.length, 2) : 0;
      s.meanPoints = meanPoints(sat.map((x) => x.points), best);
      const g = sat.length ? gradeForPoints(s.meanPoints, bands) : null;
      s.meanGrade = g?.grade ?? 'X';
      s.remark = g?.remark ?? 'No marks';
    }

    // positions: mean points first, then total marks as tie-breaker
    const key = (s: StudentResult) => s.meanPoints * 10000 + s.total;
    const classRank = rank(students, key);
    students.forEach((s) => { s.classPosition = classRank.get(s)!; s.classSize = students.length; });
    const streams = new Map<string, StudentResult[]>();
    students.forEach((s) => { const k = s.streamId ?? 'none'; streams.set(k, [...(streams.get(k) ?? []), s]); });
    for (const list of streams.values()) {
      const r = rank(list, key);
      list.forEach((s) => { s.streamPosition = r.get(s)!; s.streamSize = list.length; });
    }
    // subject positions
    for (const sub of subjectsSeen.values()) {
      const entries = students.map((s) => ({ s, r: s.subjects.find((x) => x.subjectId === sub.id && !x.absent) })).filter((e) => e.r);
      const r = rank(entries, (e) => e.r!.score ?? 0);
      entries.forEach((e) => { e.r!.subjectPosition = r.get(e)!; });
    }

    // value added vs the previous exam of the same class
    const prev = withPrevious ? await db.query.exams.findFirst({
      where: and(eq(schema.exams.schoolId, schoolId), eq(schema.exams.classId, exam.classId), lt(schema.exams.createdAt, exam.createdAt)),
      orderBy: [desc(schema.exams.createdAt)],
    }) : undefined;
    if (prev) {
      const prevResults = await this.computeResults(schoolId, prev.id, false).catch(() => null);
      const pm = new Map(prevResults?.students.map((s) => [s.studentId, s.meanPoints]) ?? []);
      for (const s of students) {
        const p = pm.get(s.studentId);
        if (p !== undefined) { s.previousMeanPoints = p; s.deviation = round(s.meanPoints - p, 3); }
      }
    }

    students.sort((a, b) => a.classPosition - b.classPosition);
    return { exam, bands, students, subjects: [...subjectsSeen.values()].sort((a, b) => a.code.localeCompare(b.code)), previousExam: prev ?? null, teacherOf };
  }

  /** Full analysis: students, subject analysis, stream comparison, grade distribution, most improved. */
  async examAnalysis(schoolId: string, examId: string, streamId?: string) {
    const r = await this.computeResults(schoolId, examId);
    const list = streamId ? r.students.filter((s) => s.streamId === streamId) : r.students;
    const gradeList = r.bands.map((b) => b.grade);
    const dist = (grades: string[]) => Object.fromEntries(gradeList.map((g) => [g, grades.filter((x) => x === g).length]));
    const mean = (xs: number[]) => (xs.length ? round(xs.reduce((a, b) => a + b, 0) / xs.length, 3) : 0);

    const subjectAnalysis = r.subjects.map((sub) => {
      const entries = list.map((s) => ({ s, x: s.subjects.find((y) => y.subjectId === sub.id && !y.absent) })).filter((e) => e.x);
      const mp = mean(entries.map((e) => e.x!.points));
      const byStream = new Map<string, number[]>();
      entries.forEach((e) => byStream.set(e.s.stream ?? '-', [...(byStream.get(e.s.stream ?? '-') ?? []), e.x!.points]));
      return {
        ...sub,
        entries: entries.length,
        meanScore: mean(entries.map((e) => e.x!.percent ?? 0)),
        meanPoints: mp,
        meanGrade: entries.length ? gradeForPoints(mp, r.bands).grade : '-',
        distribution: dist(entries.map((e) => e.x!.grade)),
        top: [...entries].sort((a, b) => (b.x!.score ?? 0) - (a.x!.score ?? 0)).slice(0, 3)
          .map((e) => ({ name: e.s.name, admNo: e.s.admNo, score: e.x!.score })),
        byStream: [...byStream.entries()].map(([stream, pts]) => ({ stream, meanPoints: mean(pts), grade: gradeForPoints(mean(pts), r.bands).grade })),
      };
    }).sort((a, b) => b.meanPoints - a.meanPoints);

    const streamMap = new Map<string, StudentResult[]>();
    r.students.forEach((s) => streamMap.set(s.stream ?? '-', [...(streamMap.get(s.stream ?? '-') ?? []), s]));
    const streamAnalysis = [...streamMap.entries()].map(([stream, ss]) => {
      const mp = mean(ss.map((s) => s.meanPoints));
      const dev = ss.filter((s) => s.deviation !== null);
      return { stream, students: ss.length, meanPoints: mp, meanGrade: gradeForPoints(mp, r.bands).grade, deviation: dev.length ? mean(dev.map((s) => s.deviation!)) : null };
    }).sort((a, b) => b.meanPoints - a.meanPoints);

    const overallMp = mean(list.map((s) => s.meanPoints));
    const withDev = list.filter((s) => s.deviation !== null);
    const genders = ['M', 'F'].map((g) => {
      const gs = list.filter((s) => s.gender === g);
      return { gender: g, students: gs.length, meanPoints: mean(gs.map((s) => s.meanPoints)) };
    });

    return {
      exam: { id: r.exam.id, name: r.exam.name, type: r.exam.type, outOf: r.exam.outOf, published: r.exam.published, className: r.exam.class.name, curriculum: r.exam.class.curriculum, term: r.exam.term },
      previousExam: r.previousExam ? { id: r.previousExam.id, name: r.previousExam.name } : null,
      summary: {
        students: list.length,
        meanPoints: overallMp,
        meanGrade: list.length ? gradeForPoints(overallMp, r.bands).grade : '-',
        meanScore: mean(list.map((s) => s.average)),
        deviation: withDev.length ? mean(withDev.map((s) => s.deviation!)) : null,
        distribution: dist(list.map((s) => s.meanGrade)),
        genders,
      },
      grades: gradeList,
      students: list,
      subjects: subjectAnalysis,
      streams: streamAnalysis,
      mostImproved: [...withDev].sort((a, b) => b.deviation! - a.deviation!).slice(0, 10)
        .map((s) => ({ name: s.name, admNo: s.admNo, stream: s.stream, deviation: s.deviation, meanGrade: s.meanGrade })),
      mostDropped: [...withDev].sort((a, b) => a.deviation! - b.deviation!).slice(0, 10).filter((s) => s.deviation! < 0)
        .map((s) => ({ name: s.name, admNo: s.admNo, stream: s.stream, deviation: s.deviation, meanGrade: s.meanGrade })),
    };
  }

  /** One student's result in one exam (report form data). */
  async studentExam(schoolId: string, examId: string, studentId: string) {
    const r = await this.computeResults(schoolId, examId);
    const s = r.students.find((x) => x.studentId === studentId);
    if (!s) throw new NotFoundException('No results for this student in this exam');
    return { exam: r.exam, bands: r.bands, result: s, subjects: r.subjects };
  }

  /** Performance trend across all exams a student sat. */
  async studentTrend(schoolId: string, studentId: string) {
    const examIds = await db.selectDistinct({ examId: schema.marks.examId }).from(schema.marks)
      .where(and(eq(schema.marks.schoolId, schoolId), eq(schema.marks.studentId, studentId)));
    if (!examIds.length) return [];
    const exams = await db.query.exams.findMany({
      where: inArray(schema.exams.id, examIds.map((e) => e.examId)), orderBy: [asc(schema.exams.createdAt)], with: { term: true },
    });
    const out = [];
    for (const e of exams) {
      const r = await this.computeResults(schoolId, e.id, false);
      const s = r.students.find((x) => x.studentId === studentId)!;
      out.push({
        examId: e.id, exam: e.name, term: `T${e.term.number} ${e.term.year}`, date: e.createdAt, meanPoints: s.meanPoints, meanGrade: s.meanGrade,
        average: s.average, classPosition: s.classPosition, classSize: s.classSize, streamPosition: s.streamPosition, streamSize: s.streamSize,
        subjects: s.subjects.map((x) => ({ code: x.code, percent: x.percent, grade: x.grade })),
      });
    }
    return out;
  }

  /** Weak topics from quizzes and CBC assessments, weak subjects from the latest exam, and matching content. */
  async recommendations(schoolId: string, studentId: string) {
    const attempts = await db.select({ answers: schema.quizAttempts.answers, quizId: schema.quizAttempts.quizId })
      .from(schema.quizAttempts).where(eq(schema.quizAttempts.studentId, studentId));
    const topicStats = new Map<string, { right: number; total: number }>();
    if (attempts.length) {
      const qs = await db.select().from(schema.questions).where(inArray(schema.questions.quizId, [...new Set(attempts.map((a) => a.quizId))]));
      const qz = await db.select({ id: schema.quizzes.id, topicId: schema.quizzes.topicId }).from(schema.quizzes)
        .where(inArray(schema.quizzes.id, [...new Set(attempts.map((a) => a.quizId))]));
      for (const a of attempts) {
        const qList = qs.filter((q) => q.quizId === a.quizId).sort((x, y) => x.order - y.order);
        qList.forEach((q, i) => {
          const topicId = q.topicId ?? qz.find((z) => z.id === a.quizId)?.topicId;
          if (!topicId) return;
          const st = topicStats.get(topicId) ?? { right: 0, total: 0 };
          st.total += 1;
          if (a.answers[i] === q.answerIndex) st.right += 1;
          topicStats.set(topicId, st);
        });
      }
    }
    const cbc = await db.select().from(schema.cbcAssessments).where(eq(schema.cbcAssessments.studentId, studentId));
    for (const c of cbc) {
      if (!c.topicId) continue;
      const st = topicStats.get(c.topicId) ?? { right: 0, total: 0 };
      st.total += 8; st.right += c.points; // treat level points out of 8
      topicStats.set(c.topicId, st);
    }
    const weakTopicIds = [...topicStats.entries()].filter(([, v]) => v.total && v.right / v.total < 0.5).map(([k]) => k);
    const weakTopics = weakTopicIds.length
      ? await db.query.topics.findMany({ where: inArray(schema.topics.id, weakTopicIds), with: { subject: true } })
      : [];

    // weakest subjects in latest exam
    const trend = await this.studentTrend(schoolId, studentId);
    const latest = trend[trend.length - 1];
    const weakSubjects = latest
      ? [...latest.subjects].filter((s) => s.percent !== null).sort((a, b) => a.percent! - b.percent!).slice(0, 3)
      : [];
    const student = await db.query.students.findFirst({ where: eq(schema.students.id, studentId), with: { stream: { with: { class: true } } } });
    const level = student?.stream?.class.level;

    const subjRows = weakSubjects.length
      ? await db.select().from(schema.subjects).where(and(eq(schema.subjects.schoolId, schoolId), inArray(schema.subjects.code, weakSubjects.map((s) => s.code))))
      : [];
    const subjectIds = subjRows.map((s) => s.id);

    const lessonConds = [eq(schema.lessons.schoolId, schoolId), eq(schema.lessons.published, true)];
    const quizConds = [eq(schema.quizzes.schoolId, schoolId), eq(schema.quizzes.published, true)];
    if (level) { lessonConds.push(eq(schema.lessons.classLevel, level)); quizConds.push(eq(schema.quizzes.classLevel, level)); }
    const lessons = (weakTopicIds.length || subjectIds.length) ? await db.select().from(schema.lessons).where(and(...lessonConds,
      sql`(${weakTopicIds.length ? inArray(schema.lessons.topicId, weakTopicIds) : sql`false`} OR ${subjectIds.length ? inArray(schema.lessons.subjectId, subjectIds) : sql`false`})`)).limit(12) : [];
    const quizzes = (weakTopicIds.length || subjectIds.length) ? await db.select().from(schema.quizzes).where(and(...quizConds,
      sql`(${weakTopicIds.length ? inArray(schema.quizzes.topicId, weakTopicIds) : sql`false`} OR ${subjectIds.length ? inArray(schema.quizzes.subjectId, subjectIds) : sql`false`})`)).limit(12) : [];

    return {
      weakTopics: weakTopics.map((t) => ({ id: t.id, name: t.name, subject: t.subject.name, accuracy: round((topicStats.get(t.id)!.right / topicStats.get(t.id)!.total) * 100, 0) })),
      weakSubjects,
      lessons: lessons.map((l) => ({ id: l.id, title: l.title, subjectId: l.subjectId, topicId: l.topicId })),
      quizzes: quizzes.map((q) => ({ id: q.id, title: q.title, subjectId: q.subjectId, topicId: q.topicId })),
    };
  }

  /** Early warning: falling grades, poor attendance, big fee balances. */
  async atRisk(schoolId: string) {
    const students = await db.select({ s: schema.students, stream: schema.streams.name, classId: schema.streams.classId, className: schema.classes.name })
      .from(schema.students)
      .leftJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
      .leftJoin(schema.classes, eq(schema.classes.id, schema.streams.classId))
      .where(and(eq(schema.students.schoolId, schoolId), eq(schema.students.status, 'ACTIVE')));

    // grade drops between the last two exams of each class
    const classIds = [...new Set(students.map((s) => s.classId).filter(Boolean))] as string[];
    const drop = new Map<string, { from: string; to: string; deviation: number }>();
    for (const cid of classIds) {
      // only published exams — drafts may have half-entered marks
      const last = await db.select().from(schema.exams).where(and(eq(schema.exams.schoolId, schoolId), eq(schema.exams.classId, cid), eq(schema.exams.published, true)))
        .orderBy(desc(schema.exams.createdAt)).limit(1);
      if (!last.length) continue;
      const r = await this.computeResults(schoolId, last[0].id);
      for (const s of r.students) if (s.deviation !== null && s.deviation <= -1) {
        drop.set(s.studentId, { from: gradeForPoints(s.previousMeanPoints!, r.bands).grade, to: s.meanGrade, deviation: s.deviation });
      }
    }

    // attendance this term
    const term = await currentTerm(schoolId);
    const att = term ? await db.select({
      studentId: schema.attendance.studentId,
      total: sql<number>`count(*)::int`,
      present: sql<number>`count(*) filter (where ${schema.attendance.status} in ('PRESENT','LATE'))::int`,
    }).from(schema.attendance)
      .where(and(eq(schema.attendance.schoolId, schoolId), gte(schema.attendance.date, term.startDate)))
      .groupBy(schema.attendance.studentId) : [];
    const attMap = new Map(att.map((a) => [a.studentId, a]));
    const bal = await balances(schoolId);

    const out = [];
    for (const row of students) {
      const reasons: string[] = [];
      let score = 0;
      const d = drop.get(row.s.id);
      if (d) { reasons.push(`Grade dropped ${d.from} → ${d.to} (${d.deviation})`); score += Math.min(40, Math.abs(d.deviation) * 15); }
      const a = attMap.get(row.s.id);
      if (a && a.total >= 5) {
        const rate = a.present / a.total;
        if (rate < 0.85) { reasons.push(`Attendance ${Math.round(rate * 100)}% this term`); score += (0.85 - rate) * 150; }
      }
      const b = bal.get(row.s.id);
      if (b && b.billed > 0 && b.balance / b.billed > 0.5) { reasons.push(`Fee balance KES ${Math.round(b.balance).toLocaleString()}`); score += 15; }
      if (reasons.length) out.push({
        studentId: row.s.id, admNo: row.s.admNo, name: `${row.s.firstName} ${row.s.lastName}`, className: row.className, stream: row.stream,
        riskScore: Math.round(Math.min(100, score)), level: score >= 50 ? 'HIGH' : score >= 25 ? 'MEDIUM' : 'LOW', reasons,
      });
    }
    return out.sort((x, y) => y.riskScore - x.riskScore);
  }

  async dashboard(schoolId: string) {
    const term = await currentTerm(schoolId);
    const today = todayKE();
    const [{ students }] = await db.select({ students: sql<number>`count(*)::int` }).from(schema.students)
      .where(and(eq(schema.students.schoolId, schoolId), eq(schema.students.status, 'ACTIVE')));
    const [{ staff }] = await db.select({ staff: sql<number>`count(*)::int` }).from(schema.users)
      .where(and(eq(schema.users.schoolId, schoolId), inArray(schema.users.role, ['ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR'])));
    const [att] = await db.select({
      marked: sql<number>`count(*)::int`,
      present: sql<number>`count(*) filter (where ${schema.attendance.status} in ('PRESENT','LATE'))::int`,
    }).from(schema.attendance).where(and(eq(schema.attendance.schoolId, schoolId), eq(schema.attendance.date, today)));

    let billed = 0, collected = 0;
    if (term) {
      [{ billed }] = await db.select({ billed: sql<number>`coalesce(sum(${schema.invoices.amount}),0)::float` }).from(schema.invoices)
        .where(and(eq(schema.invoices.schoolId, schoolId), eq(schema.invoices.termId, term.id)));
      [{ collected }] = await db.select({ collected: sql<number>`coalesce(sum(${schema.payments.amount}),0)::float` }).from(schema.payments)
        .where(and(eq(schema.payments.schoolId, schoolId), eq(schema.payments.status, 'CONFIRMED'),
          gte(schema.payments.createdAt, new Date(term.startDate))));
    }
    const since = new Date(Date.now() - 13 * 864e5);
    const daily = await db.select({
      day: sql<string>`to_char(${schema.payments.createdAt}, 'YYYY-MM-DD')`,
      amount: sql<number>`sum(${schema.payments.amount})::float`,
    }).from(schema.payments)
      .where(and(eq(schema.payments.schoolId, schoolId), eq(schema.payments.status, 'CONFIRMED'), gte(schema.payments.createdAt, since)))
      .groupBy(sql`1`).orderBy(sql`1`);
    const days = Array.from({ length: 14 }, (_, i) => new Date(since.getTime() + i * 864e5).toISOString().slice(0, 10));
    const collections = days.map((d) => ({ day: d, amount: daily.find((x) => x.day === d)?.amount ?? 0 }));

    // latest exam mean grade per class
    const classes = await db.select().from(schema.classes).where(eq(schema.classes.schoolId, schoolId)).orderBy(asc(schema.classes.level));
    const performance = [];
    for (const c of classes) {
      const [e] = await db.select().from(schema.exams).where(and(eq(schema.exams.schoolId, schoolId), eq(schema.exams.classId, c.id), eq(schema.exams.published, true)))
        .orderBy(desc(schema.exams.createdAt)).limit(1);
      if (!e) continue;
      const a = await this.examAnalysis(schoolId, e.id);
      if (a.summary.students) performance.push({ className: c.name, exam: e.name, meanPoints: a.summary.meanPoints, meanGrade: a.summary.meanGrade, deviation: a.summary.deviation });
    }
    const [{ sms }] = await db.select({ sms: sql<number>`count(*)::int` }).from(schema.messages)
      .where(and(eq(schema.messages.schoolId, schoolId), gte(schema.messages.createdAt, new Date(Date.now() - 30 * 864e5))));

    return {
      term, students, staff,
      attendanceToday: { marked: att?.marked ?? 0, present: att?.present ?? 0 },
      fees: { billed, collected, rate: billed ? round((collected / billed) * 100, 1) : 0 },
      collections, performance, messages30d: sms,
    };
  }
}

@Controller('analytics')
export class AnalyticsController {
  constructor(private a: AnalyticsService) {}

  @Get('dashboard') @Roles(...STAFF)
  dashboard(@SchoolId() sid: string) { return this.a.dashboard(sid); }

  @Get('exam/:id') @Roles(...STAFF)
  exam(@SchoolId() sid: string, @Param('id') id: string, @Query('streamId') streamId?: string) { return this.a.examAnalysis(sid, id, streamId); }

  @Get('at-risk') @Roles(...STAFF)
  atRisk(@SchoolId() sid: string) { return this.a.atRisk(sid); }

  @Get('student/:id/trend')
  async trend(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const st = await assertStudentAccess(u, id);
    return this.a.studentTrend(st.schoolId, id);
  }

  @Get('student/:id/recommendations')
  async recs(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const st = await assertStudentAccess(u, id);
    return this.a.recommendations(st.schoolId, id);
  }
}

@Module({ providers: [AnalyticsService], controllers: [AnalyticsController], exports: [AnalyticsService] })
export class AnalyticsModule {}
