import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { and, asc, desc, eq, inArray, SQL } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, Roles, SchoolId, STAFF } from '../common/auth';
import { parse, z } from '../common/validate';
import { assertStudentAccess } from '../common/access';

const uuid = z.string().uuid();

async function studentFor(u: AuthUser) {
  const st = await db.query.students.findFirst({ where: eq(schema.students.userId, u.sub), with: { stream: { with: { class: true } } } });
  if (!st) throw new ForbiddenException('Only students can do this');
  return st;
}

const LessonIn = z.object({
  subjectId: uuid, topicId: uuid.nullable().optional(), classLevel: z.number().int(), title: z.string().min(2),
  content: z.string().min(1), videoUrl: z.string().url().nullable().optional(), attachmentUrl: z.string().nullable().optional(),
  lowData: z.boolean().default(true), published: z.boolean().default(true),
});
const QuestionIn = z.object({
  text: z.string().min(2), options: z.array(z.string().min(1)).min(2).max(6), answerIndex: z.number().int().min(0),
  explanation: z.string().optional(), topicId: uuid.optional(),
});
const QuizIn = z.object({
  subjectId: uuid, topicId: uuid.optional(), lessonId: uuid.optional(), classLevel: z.number().int(), title: z.string().min(2),
  timeLimitMin: z.number().int().min(1).max(300).optional(), published: z.boolean().default(true), questions: z.array(QuestionIn).min(1),
});

@Controller('elearning')
export class ElearningController {
  // ───── Lessons ─────
  @Get('lessons')
  async lessons(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Query('subjectId') subjectId?: string, @Query('classLevel') classLevel?: string, @Query('topicId') topicId?: string) {
    const conds: SQL[] = [eq(schema.lessons.schoolId, sid)];
    if (subjectId) conds.push(eq(schema.lessons.subjectId, subjectId));
    if (topicId) conds.push(eq(schema.lessons.topicId, topicId));
    let progress: string[] = [];
    if (u.role === 'STUDENT' || u.role === 'PARENT') {
      conds.push(eq(schema.lessons.published, true));
      if (u.role === 'STUDENT') {
        const st = await studentFor(u);
        if (st.stream) conds.push(eq(schema.lessons.classLevel, st.stream.class.level));
        progress = (await db.select().from(schema.lessonProgress).where(and(eq(schema.lessonProgress.studentId, st.id), eq(schema.lessonProgress.completed, true)))).map((p) => p.lessonId);
      }
    } else if (classLevel) conds.push(eq(schema.lessons.classLevel, Number(classLevel)));
    const rows = await db.query.lessons.findMany({
      where: and(...conds), orderBy: [asc(schema.lessons.classLevel), desc(schema.lessons.createdAt)],
      with: { subject: { columns: { name: true, code: true } }, topic: { columns: { name: true } } },
      columns: { content: false },
    });
    return rows.map((l) => ({ ...l, completed: progress.includes(l.id) }));
  }

  @Get('lessons/:id')
  async lesson(@SchoolId() sid: string, @Param('id') id: string) {
    const l = await db.query.lessons.findFirst({ where: and(eq(schema.lessons.id, id), eq(schema.lessons.schoolId, sid)), with: { subject: true, topic: true } });
    if (!l) throw new NotFoundException('Lesson not found');
    const quizzes = await db.select({ id: schema.quizzes.id, title: schema.quizzes.title }).from(schema.quizzes)
      .where(and(eq(schema.quizzes.lessonId, id), eq(schema.quizzes.published, true)));
    return { ...l, quizzes };
  }

  @Post('lessons') @Roles(...STAFF)
  async createLesson(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(LessonIn, b);
    const [l] = await db.insert(schema.lessons).values({ schoolId: sid, ...d, authorId: u.sub }).returning();
    return l;
  }

  @Patch('lessons/:id') @Roles(...STAFF)
  async updateLesson(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(LessonIn.partial(), b);
    await db.update(schema.lessons).set(d).where(and(eq(schema.lessons.id, id), eq(schema.lessons.schoolId, sid)));
    return { ok: true };
  }

  @Delete('lessons/:id') @Roles(...STAFF)
  async deleteLesson(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.lessons).where(and(eq(schema.lessons.id, id), eq(schema.lessons.schoolId, sid)));
    return { ok: true };
  }

  @Post('lessons/:id/complete') @Roles('STUDENT')
  async complete(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const st = await studentFor(u);
    await db.insert(schema.lessonProgress).values({ lessonId: id, studentId: st.id, completed: true })
      .onConflictDoUpdate({ target: [schema.lessonProgress.lessonId, schema.lessonProgress.studentId], set: { completed: true } });
    return { ok: true };
  }

  // ───── Quizzes ─────
  @Get('quizzes')
  async quizzes(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Query('subjectId') subjectId?: string, @Query('classLevel') classLevel?: string) {
    const conds: SQL[] = [eq(schema.quizzes.schoolId, sid)];
    if (subjectId) conds.push(eq(schema.quizzes.subjectId, subjectId));
    let attempts: (typeof schema.quizAttempts.$inferSelect)[] = [];
    if (u.role === 'STUDENT') {
      const st = await studentFor(u);
      conds.push(eq(schema.quizzes.published, true));
      if (st.stream) conds.push(eq(schema.quizzes.classLevel, st.stream.class.level));
      attempts = await db.select().from(schema.quizAttempts).where(eq(schema.quizAttempts.studentId, st.id));
    } else if (classLevel) conds.push(eq(schema.quizzes.classLevel, Number(classLevel)));
    const rows = await db.query.quizzes.findMany({
      where: and(...conds), orderBy: [desc(schema.quizzes.createdAt)],
      with: { subject: { columns: { name: true, code: true } }, questions: { columns: { id: true } } },
    });
    return rows.map(({ questions, ...q }) => {
      const mine = attempts.filter((a) => a.quizId === q.id);
      const best = mine.length ? Math.max(...mine.map((a) => Math.round((a.score / a.total) * 100))) : null;
      return { ...q, questionCount: questions.length, attempts: mine.length, bestPercent: best };
    });
  }

  /** Students receive questions without answers; staff get the full quiz. */
  @Get('quizzes/:id')
  async quiz(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('id') id: string) {
    const q = await db.query.quizzes.findFirst({
      where: and(eq(schema.quizzes.id, id), eq(schema.quizzes.schoolId, sid)),
      with: { questions: { orderBy: [asc(schema.questions.order)] }, subject: true },
    });
    if (!q) throw new NotFoundException('Quiz not found');
    if (u.role === 'STUDENT' || u.role === 'PARENT') {
      return { ...q, questions: q.questions.map(({ answerIndex, explanation, ...rest }) => rest) };
    }
    return q;
  }

  @Post('quizzes') @Roles(...STAFF)
  async createQuiz(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(QuizIn, b);
    for (const q of d.questions) if (q.answerIndex >= q.options.length) throw new BadRequestException(`Answer index out of range for "${q.text}"`);
    const { questions, ...quiz } = d;
    const [row] = await db.insert(schema.quizzes).values({ schoolId: sid, ...quiz, authorId: u.sub }).returning();
    await db.insert(schema.questions).values(questions.map((q, i) => ({ ...q, quizId: row.id, order: i, topicId: q.topicId ?? d.topicId })));
    return row;
  }

  @Patch('quizzes/:id') @Roles(...STAFF)
  async updateQuiz(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(QuizIn.partial(), b);
    const q = await db.query.quizzes.findFirst({ where: and(eq(schema.quizzes.id, id), eq(schema.quizzes.schoolId, sid)) });
    if (!q) throw new NotFoundException('Quiz not found');
    const { questions, ...rest } = d;
    if (Object.keys(rest).length) await db.update(schema.quizzes).set(rest).where(eq(schema.quizzes.id, id));
    if (questions) {
      await db.delete(schema.questions).where(eq(schema.questions.quizId, id));
      await db.insert(schema.questions).values(questions.map((x, i) => ({ ...x, quizId: id, order: i, topicId: x.topicId ?? rest.topicId ?? q.topicId })));
    }
    return { ok: true };
  }

  @Delete('quizzes/:id') @Roles(...STAFF)
  async deleteQuiz(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.quizzes).where(and(eq(schema.quizzes.id, id), eq(schema.quizzes.schoolId, sid)));
    return { ok: true };
  }

  /** Auto-marks a quiz attempt and returns feedback per question. */
  @Post('quizzes/:id/attempt') @Roles('STUDENT')
  async attempt(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ answers: z.array(z.number().int().min(-1)) }), b);
    const st = await studentFor(u);
    const q = await db.query.quizzes.findFirst({ where: and(eq(schema.quizzes.id, id), eq(schema.quizzes.schoolId, sid)), with: { questions: { orderBy: [asc(schema.questions.order)] } } });
    if (!q || !q.published) throw new NotFoundException('Quiz not found');
    const results = q.questions.map((qq, i) => ({ questionId: qq.id, chosen: d.answers[i] ?? -1, correct: qq.answerIndex, isCorrect: d.answers[i] === qq.answerIndex, explanation: qq.explanation }));
    const score = results.filter((r) => r.isCorrect).length;
    const [att] = await db.insert(schema.quizAttempts).values({ quizId: id, studentId: st.id, answers: results.map((r) => r.chosen), score, total: q.questions.length }).returning();
    return { attemptId: att.id, score, total: q.questions.length, percent: q.questions.length ? Math.round((score / q.questions.length) * 100) : 0, results };
  }

  @Get('quizzes/:id/results') @Roles(...STAFF)
  async results(@SchoolId() sid: string, @Param('id') id: string) {
    const q = await db.query.quizzes.findFirst({ where: and(eq(schema.quizzes.id, id), eq(schema.quizzes.schoolId, sid)), with: { questions: { orderBy: [asc(schema.questions.order)] } } });
    if (!q) throw new NotFoundException('Quiz not found');
    const atts = await db.select({ a: schema.quizAttempts, admNo: schema.students.admNo, first: schema.students.firstName, last: schema.students.lastName })
      .from(schema.quizAttempts).innerJoin(schema.students, eq(schema.students.id, schema.quizAttempts.studentId))
      .where(eq(schema.quizAttempts.quizId, id)).orderBy(desc(schema.quizAttempts.createdAt));
    const perQuestion = q.questions.map((qq, i) => {
      const n = atts.length;
      const right = atts.filter((x) => x.a.answers[i] === qq.answerIndex).length;
      return { questionId: qq.id, text: qq.text, correctRate: n ? Math.round((right / n) * 100) : null };
    });
    return {
      quiz: { id: q.id, title: q.title }, attempts: atts.map((x) => ({ ...x.a, admNo: x.admNo, name: `${x.first} ${x.last}` })),
      average: atts.length ? Math.round((atts.reduce((s, x) => s + x.a.score / x.a.total, 0) / atts.length) * 100) : null, perQuestion,
    };
  }

  // ───── Assignments ─────
  @Get('assignments')
  async assignments(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Query('streamId') streamId?: string) {
    const conds: SQL[] = [eq(schema.assignments.schoolId, sid)];
    let studentId: string | null = null;
    if (u.role === 'STUDENT') {
      const st = await studentFor(u);
      if (!st.streamId) return [];
      conds.push(eq(schema.assignments.streamId, st.streamId));
      studentId = st.id;
    } else if (streamId) conds.push(eq(schema.assignments.streamId, streamId));
    const rows = await db.select({ a: schema.assignments, subject: schema.subjects.name, stream: schema.streams.name })
      .from(schema.assignments).innerJoin(schema.subjects, eq(schema.subjects.id, schema.assignments.subjectId))
      .innerJoin(schema.streams, eq(schema.streams.id, schema.assignments.streamId))
      .where(and(...conds)).orderBy(desc(schema.assignments.dueDate));
    const subs = rows.length ? await db.select().from(schema.submissions).where(inArray(schema.submissions.assignmentId, rows.map((r) => r.a.id))) : [];
    return rows.map((r) => ({
      ...r.a, subject: r.subject, stream: r.stream,
      submissions: subs.filter((s) => s.assignmentId === r.a.id).length,
      mine: studentId ? subs.find((s) => s.assignmentId === r.a.id && s.studentId === studentId) ?? null : undefined,
    }));
  }

  @Post('assignments') @Roles(...STAFF)
  async createAssignment(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({ subjectId: uuid, streamId: uuid, title: z.string().min(2), instructions: z.string().min(2), dueDate: z.string(), maxScore: z.number().int().default(100) }), b);
    const [row] = await db.insert(schema.assignments).values({ schoolId: sid, ...d, dueDate: new Date(d.dueDate), authorId: u.sub }).returning();
    return row;
  }

  @Delete('assignments/:id') @Roles(...STAFF)
  async deleteAssignment(@SchoolId() sid: string, @Param('id') id: string) {
    await db.delete(schema.assignments).where(and(eq(schema.assignments.id, id), eq(schema.assignments.schoolId, sid)));
    return { ok: true };
  }

  @Post('assignments/:id/submit') @Roles('STUDENT')
  async submit(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ text: z.string().optional(), fileUrl: z.string().optional() }).refine((x) => x.text || x.fileUrl, 'Add text or a file'), b);
    const st = await studentFor(u);
    const a = await db.query.assignments.findFirst({ where: and(eq(schema.assignments.id, id), eq(schema.assignments.schoolId, sid)) });
    if (!a || a.streamId !== st.streamId) throw new NotFoundException('Assignment not found');
    const [row] = await db.insert(schema.submissions).values({ assignmentId: id, studentId: st.id, ...d })
      .onConflictDoUpdate({ target: [schema.submissions.assignmentId, schema.submissions.studentId], set: { ...d } }).returning();
    return row;
  }

  @Get('assignments/:id/submissions') @Roles(...STAFF)
  async submissions(@SchoolId() sid: string, @Param('id') id: string) {
    const a = await db.query.assignments.findFirst({ where: and(eq(schema.assignments.id, id), eq(schema.assignments.schoolId, sid)) });
    if (!a) throw new NotFoundException('Assignment not found');
    const sts = await db.select().from(schema.students).where(and(eq(schema.students.streamId, a.streamId), eq(schema.students.status, 'ACTIVE'))).orderBy(asc(schema.students.admNo));
    const subs = await db.select().from(schema.submissions).where(eq(schema.submissions.assignmentId, id));
    return { assignment: a, rows: sts.map((s) => ({ studentId: s.id, admNo: s.admNo, name: `${s.firstName} ${s.lastName}`, submission: subs.find((x) => x.studentId === s.id) ?? null })) };
  }

  @Post('submissions/:id/grade') @Roles(...STAFF)
  async grade(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ score: z.number().min(0), feedback: z.string().optional() }), b);
    const s = await db.query.submissions.findFirst({ where: eq(schema.submissions.id, id) });
    if (!s) throw new NotFoundException();
    const a = await db.query.assignments.findFirst({ where: eq(schema.assignments.id, s.assignmentId) });
    if (a?.schoolId !== sid) throw new NotFoundException();
    await db.update(schema.submissions).set(d).where(eq(schema.submissions.id, id));
    return { ok: true };
  }

  /** Learning activity for a student (parents & teachers). */
  @Get('student/:id/activity')
  async activity(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    await assertStudentAccess(u, id);
    const attempts = await db.select({ a: schema.quizAttempts, title: schema.quizzes.title }).from(schema.quizAttempts)
      .innerJoin(schema.quizzes, eq(schema.quizzes.id, schema.quizAttempts.quizId))
      .where(eq(schema.quizAttempts.studentId, id)).orderBy(desc(schema.quizAttempts.createdAt)).limit(50);
    const completed = await db.select({ p: schema.lessonProgress, title: schema.lessons.title }).from(schema.lessonProgress)
      .innerJoin(schema.lessons, eq(schema.lessons.id, schema.lessonProgress.lessonId))
      .where(and(eq(schema.lessonProgress.studentId, id), eq(schema.lessonProgress.completed, true)));
    return {
      quizzes: attempts.map((x) => ({ id: x.a.id, quiz: x.title, score: x.a.score, total: x.a.total, date: x.a.createdAt })),
      lessonsCompleted: completed.map((x) => ({ lessonId: x.p.lessonId, title: x.title, date: x.p.updatedAt })),
    };
  }
}

@Module({ controllers: [ElearningController] })
export class ElearningModule {}
