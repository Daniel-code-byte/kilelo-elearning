/**
 * Demo data: one secondary school with two classes, ~120 students, two exams, attendance, fees, lessons and quizzes.
 *   Super admin  super@kilelo.app        / Kilelo@2026
 *   School admin admin@demo.kilelo.app   / Kilelo@2026   (school code: demo)
 *   Teacher      teacher@demo.kilelo.app / Kilelo@2026
 *   Bursar       bursar@demo.kilelo.app  / Kilelo@2026
 *   Parent       0712000001              / 123456
 *   Student      ADM 3001 + school code demo / 123456
 */
import * as bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { db, pool, schema } from './client';
import { SetupService } from '../modules/setup.service';
import { receiptNo } from '../common/access';

const FIRST_M = ['Brian', 'Kevin', 'Dennis', 'Collins', 'Victor', 'Ian', 'Felix', 'Moses', 'Samuel', 'Peter', 'Allan', 'Erick', 'Lemayian', 'Kiprono', 'Otieno', 'Mutua'];
const FIRST_F = ['Faith', 'Mercy', 'Joy', 'Sharon', 'Esther', 'Cynthia', 'Ann', 'Grace', 'Naserian', 'Wanjiru', 'Achieng', 'Chebet', 'Nkirote', 'Mwende', 'Purity', 'Lucy'];
const LAST = ['Kamau', 'Odhiambo', 'Wanjiku', 'Kiptoo', 'Lekishon', 'Lesuuda', 'Mwangi', 'Njoroge', 'Ochieng', 'Mutiso', 'Lenaiyara', 'Lolosoli', 'Cheruiyot', 'Kariuki', 'Barasa', 'Ndungu'];

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

async function main() {
  const existing = await db.query.schools.findFirst({ where: eq(schema.schools.code, 'demo') });
  if (existing) { console.log('Demo school already exists — skipping seed. Drop the database to reseed.'); return; }
  const hash = await bcrypt.hash('Kilelo@2026', 10);
  const pin = await bcrypt.hash('123456', 10);

  await db.insert(schema.users).values({ name: 'Kilelo Super Admin', email: 'super@kilelo.app', passwordHash: hash, role: 'SUPER_ADMIN' }).onConflictDoNothing();

  const [school] = await db.insert(schema.schools).values({
    name: 'Kilelo Demo High School', code: 'demo', county: 'Samburu', level: 'SECONDARY', phone: '0700000000', email: 'info@demo.kilelo.app',
    motto: 'Strive for the peak', address: 'P.O. Box 1, Maralal', plan: 'PRO', mpesaShortcode: '174379',
  }).returning();
  const sid = school.id;
  await new SetupService().bootstrapSchool(sid, 'SECONDARY');

  const staff = await db.insert(schema.users).values([
    { schoolId: sid, name: 'Grace Lenkupae', email: 'admin@demo.kilelo.app', phone: '254700000001', passwordHash: hash, role: 'ADMIN', initials: 'GL' },
    { schoolId: sid, name: 'John Lesiamon', email: 'principal@demo.kilelo.app', phone: '254700000002', passwordHash: hash, role: 'PRINCIPAL', initials: 'JL' },
    { schoolId: sid, name: 'Mary Achieng', email: 'teacher@demo.kilelo.app', phone: '254700000003', passwordHash: hash, role: 'TEACHER', initials: 'MA', tscNumber: '558812' },
    { schoolId: sid, name: 'Peter Kiplagat', email: 'teacher2@demo.kilelo.app', phone: '254700000004', passwordHash: hash, role: 'TEACHER', initials: 'PK', tscNumber: '612009' },
    { schoolId: sid, name: 'Ruth Naeku', email: 'bursar@demo.kilelo.app', phone: '254700000005', passwordHash: hash, role: 'BURSAR', initials: 'RN' },
  ]).returning();
  const [, , t1, t2] = staff;

  const term = (await db.query.terms.findFirst({ where: and(eq(schema.terms.schoolId, sid), eq(schema.terms.current, true)) }))!;
  const classes = (await db.query.classes.findMany({ where: eq(schema.classes.schoolId, sid), with: { streams: true } }))
    .sort((a, b) => (a.curriculum === b.curriculum ? a.level - b.level : a.curriculum === 'EIGHT_FOUR_FOUR' ? -1 : 1));
  const subjects = await db.select().from(schema.subjects).where(eq(schema.subjects.schoolId, sid));

  // teaching assignments: Mary — ENG/KIS/CRE, Peter — MAT/sciences; others alternate
  for (const c of classes) {
    const subs = subjects.filter((s) => s.curriculum === c.curriculum);
    for (const st of c.streams) {
      await db.update(schema.streams).set({ classTeacherId: st.name === 'East' ? t1.id : t2.id }).where(eq(schema.streams.id, st.id));
      for (const [i, s] of subs.entries()) {
        const teacher = ['ENG', 'KIS', 'CRE', 'HIS', 'SST', 'RE'].includes(s.code) ? t1 : ['MAT', 'BIO', 'CHE', 'PHY', 'ISC', 'PTS'].includes(s.code) ? t2 : i % 2 ? t1 : t2;
        await db.insert(schema.teacherSubjects).values({ schoolId: sid, teacherId: teacher.id, subjectId: s.id, streamId: st.id }).onConflictDoNothing();
      }
    }
  }

  // students
  let adm = 3001;
  const allStudents: { id: string; classId: string; ability: number; streamId: string }[] = [];
  let firstParentDone = false;
  for (const c of classes) {
    for (const st of c.streams) {
      for (let i = 0; i < 20; i++) {
        const girl = rnd() < 0.5;
        const first = pick(girl ? FIRST_F : FIRST_M);
        const last = pick(LAST);
        const [s] = await db.insert(schema.students).values({
          schoolId: sid, admNo: String(adm++), firstName: first, lastName: last, gender: girl ? 'F' : 'M', streamId: st.id, entryScore: Math.round(250 + rnd() * 170),
        }).returning();
        const phone = firstParentDone ? `2547${String(10000000 + Math.floor(rnd() * 89999999)).slice(0, 8)}` : '254712000001';
        const [g] = await db.insert(schema.guardians).values({ schoolId: sid, name: `${pick(['Mr.', 'Mrs.'])} ${last}`, phone, relationship: 'Parent' }).onConflictDoNothing().returning();
        if (g) await db.insert(schema.studentGuardians).values({ studentId: s.id, guardianId: g.id });
        if (!firstParentDone && g) {
          const [pu] = await db.insert(schema.users).values({ schoolId: sid, name: g.name, phone, role: 'PARENT', passwordHash: pin }).returning();
          await db.update(schema.guardians).set({ userId: pu.id }).where(eq(schema.guardians.id, g.id));
          const [su] = await db.insert(schema.users).values({ schoolId: sid, name: `${first} ${last}`, username: s.admNo, role: 'STUDENT', passwordHash: pin }).returning();
          await db.update(schema.students).set({ userId: su.id }).where(eq(schema.students.id, s.id));
          firstParentDone = true;
        }
        allStudents.push({ id: s.id, classId: c.id, ability: 35 + rnd() * 50, streamId: st.id });
      }
    }
  }

  // exams: opener (older) then mid-term
  for (const c of classes) {
    const subs = subjects.filter((s) => s.curriculum === c.curriculum);
    const sts = allStudents.filter((s) => s.classId === c.id);
    for (const [k, name] of ['Opener Exam', 'Mid-Term Exam'].entries()) {
      const [exam] = await db.insert(schema.exams).values({
        schoolId: sid, termId: term.id, classId: c.id, name, type: k ? 'MIDTERM' : 'OPENER', published: true,
        createdAt: new Date(Date.now() - (k ? 10 : 40) * 864e5),
      }).returning();
      const vals = [];
      for (const s of sts) {
        const drift = k ? (rnd() - 0.45) * 14 : 0;
        for (const sub of subs) {
          const bias = ['MAT', 'CHE', 'PHY'].includes(sub.code) ? -8 : ['KIS', 'CRE', 'SST'].includes(sub.code) ? 6 : 0;
          vals.push({ schoolId: sid, examId: exam.id, studentId: s.id, subjectId: sub.id, score: clamp(s.ability + bias + drift + (rnd() - 0.5) * 22), teacherId: t1.id });
        }
        s.ability += drift;
      }
      for (let i = 0; i < vals.length; i += 500) await db.insert(schema.marks).values(vals.slice(i, i + 500));
    }
  }

  // attendance: last 15 school days
  const days: string[] = [];
  for (let d = 1; days.length < 15; d++) {
    const dt = new Date(Date.now() - d * 864e5);
    if (dt.getDay() !== 0 && dt.getDay() !== 6) days.push(dt.toISOString().slice(0, 10));
  }
  const att = [];
  for (const s of allStudents) {
    const absentee = rnd() < 0.1;
    for (const day of days) {
      const r = rnd();
      const status = r < (absentee ? 0.3 : 0.04) ? 'ABSENT' : r < (absentee ? 0.4 : 0.1) ? 'LATE' : 'PRESENT';
      att.push({ schoolId: sid, studentId: s.id, date: day, status: status as 'ABSENT' | 'LATE' | 'PRESENT', source: rnd() < 0.5 ? 'BIOMETRIC' : 'MANUAL' });
    }
  }
  for (let i = 0; i < att.length; i += 1000) await db.insert(schema.attendance).values(att.slice(i, i + 1000));

  // fees
  for (const c of classes) {
    const items = [{ name: 'Tuition', amount: 12000 }, { name: 'Boarding', amount: 9000 }, { name: 'Activity', amount: 1500 }, { name: 'Development', amount: 2500 }];
    const total = items.reduce((a, b) => a + b.amount, 0);
    await db.insert(schema.feeStructures).values({ schoolId: sid, termId: term.id, classId: c.id, items, total });
    for (const s of allStudents.filter((x) => x.classId === c.id)) {
      await db.insert(schema.invoices).values({ schoolId: sid, studentId: s.id, termId: term.id, amount: total, description: `Term ${term.number} ${term.year} fees` });
      const paidShare = rnd();
      if (paidShare > 0.15) {
        const n = 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) {
          await db.insert(schema.payments).values({
            schoolId: sid, studentId: s.id, amount: Math.round((total * paidShare) / n / 100) * 100, method: rnd() < 0.8 ? 'MPESA' : 'BANK',
            reference: `S${Math.floor(rnd() * 1e9).toString(36).toUpperCase()}${i}`, status: 'CONFIRMED', receiptNo: receiptNo(),
            createdAt: new Date(Date.now() - Math.floor(rnd() * 13) * 864e5),
          });
        }
      }
    }
  }
  await db.insert(schema.payments).values({ schoolId: sid, amount: 5000, method: 'MPESA', reference: 'SDEMOUNMATCH', accountRef: '30O1', phone: '254722000111', payerName: 'JAMES OLE', status: 'UNMATCHED', receiptNo: receiptNo() });

  // e-learning: topics, lessons, quizzes
  const f3 = classes.find((c) => c.name === 'Form 3')!;
  const mat = subjects.find((s) => s.code === 'MAT' && s.curriculum === 'EIGHT_FOUR_FOUR')!;
  const bio = subjects.find((s) => s.code === 'BIO')!;
  const [quad, logs] = await db.insert(schema.topics).values([
    { subjectId: mat.id, name: 'Quadratic Expressions and Equations', classLevel: 3, order: 1 },
    { subjectId: mat.id, name: 'Logarithms', classLevel: 3, order: 2 },
  ]).returning();
  const [genetics] = await db.insert(schema.topics).values([{ subjectId: bio.id, name: 'Genetics', classLevel: 4, order: 1 }]).returning();

  const [l1] = await db.insert(schema.lessons).values({
    schoolId: sid, subjectId: mat.id, topicId: quad.id, classLevel: f3.level, authorId: t2.id, title: 'Solving quadratic equations by factorisation',
    content: `# Solving quadratics by factorisation\n\nA quadratic equation has the form **ax² + bx + c = 0**.\n\n## Steps\n1. Write the equation so one side is 0.\n2. Find two numbers that multiply to **ac** and add to **b**.\n3. Split the middle term and factorise by grouping.\n4. Set each factor to zero and solve.\n\n## Example\nSolve x² + 5x + 6 = 0\n\n- ac = 6, b = 5 → the numbers are 2 and 3\n- (x + 2)(x + 3) = 0\n- x = −2 or x = −3\n\n> Tip: always check your answers by substituting back.`,
  }).returning();
  await db.insert(schema.lessons).values({
    schoolId: sid, subjectId: mat.id, topicId: logs.id, classLevel: f3.level, authorId: t2.id, title: 'Laws of logarithms',
    content: `# Laws of logarithms\n\n- log(ab) = log a + log b\n- log(a/b) = log a − log b\n- log(aⁿ) = n log a\n- log₁₀10 = 1 and log 1 = 0\n\n## Example\nlog 2 + log 5 = log 10 = 1`,
  });
  const [qz] = await db.insert(schema.quizzes).values({ schoolId: sid, subjectId: mat.id, topicId: quad.id, lessonId: l1.id, classLevel: f3.level, title: 'Quadratics quick check', authorId: t2.id, timeLimitMin: 10 }).returning();
  await db.insert(schema.questions).values([
    { quizId: qz.id, order: 0, text: 'Solve x² − 9 = 0', options: ['x = 3 only', 'x = ±3', 'x = 9', 'x = ±9'], answerIndex: 1, explanation: 'x² = 9 so x = 3 or x = −3.', topicId: quad.id },
    { quizId: qz.id, order: 1, text: 'Factorise x² + 7x + 12', options: ['(x+3)(x+4)', '(x+2)(x+6)', '(x+1)(x+12)', '(x−3)(x−4)'], answerIndex: 0, explanation: '3 × 4 = 12 and 3 + 4 = 7.', topicId: quad.id },
    { quizId: qz.id, order: 2, text: 'The roots of x² − 5x + 6 = 0 are', options: ['2 and 3', '−2 and −3', '1 and 6', '−1 and 6'], answerIndex: 0, explanation: '(x−2)(x−3) = 0.', topicId: quad.id },
    { quizId: qz.id, order: 3, text: 'Which is a quadratic equation?', options: ['2x + 1 = 0', 'x³ = 8', '3x² − x = 4', '1/x = 2'], answerIndex: 2, explanation: 'Highest power of x is 2.', topicId: quad.id },
  ]);
  void genetics;

  // the demo student attempted the quiz and struggled → shows up in recommendations
  const demoStudent = await db.query.students.findFirst({ where: and(eq(schema.students.schoolId, sid), eq(schema.students.admNo, '3001')) });
  if (demoStudent && f3.streams.some((s) => s.id === demoStudent.streamId)) {
    await db.insert(schema.quizAttempts).values({ quizId: qz.id, studentId: demoStudent.id, answers: [0, 1, 0, 1], score: 1, total: 4 });
  }

  console.log('✓ Demo school seeded (code: demo). Logins are listed at the top of src/db/seed.ts');
}

main().then(() => pool.end()).catch(async (e) => { console.error(e); await pool.end(); process.exit(1); });
