// Kilelo database schema (Drizzle ORM / PostgreSQL)
import {
  pgTable, pgEnum, uuid, text, integer, doublePrecision, boolean, timestamp, date, jsonb,
  uniqueIndex, index, primaryKey,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());
const schoolRef = () => uuid('school_id').notNull().references(() => schools.id, { onDelete: 'cascade' });

export const roleEnum = pgEnum('role', ['SUPER_ADMIN', 'ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR', 'PARENT', 'STUDENT']);
export const curriculumEnum = pgEnum('curriculum', ['EIGHT_FOUR_FOUR', 'CBC']);
export const schoolLevelEnum = pgEnum('school_level', ['PRIMARY', 'JUNIOR', 'SECONDARY', 'MIXED']);
export const attendanceEnum = pgEnum('attendance_status', ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED']);
export const payMethodEnum = pgEnum('payment_method', ['MPESA', 'CASH', 'BANK', 'CHEQUE']);
export const payStatusEnum = pgEnum('payment_status', ['CONFIRMED', 'UNMATCHED', 'REVERSED']);
export const channelEnum = pgEnum('channel', ['SMS', 'WHATSAPP']);

export type Role = (typeof roleEnum.enumValues)[number];
export type Curriculum = (typeof curriculumEnum.enumValues)[number];

// ───────────────────────── Schools & users ─────────────────────────
export const schools = pgTable('schools', {
  id: id(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  county: text('county'),
  level: schoolLevelEnum('level').notNull().default('SECONDARY'),
  phone: text('phone'),
  email: text('email'),
  motto: text('motto'),
  logoUrl: text('logo_url'),
  address: text('address'),
  plan: text('plan').notNull().default('TRIAL'),
  planExpiresAt: timestamp('plan_expires_at', { withTimezone: true }),
  lateAfter: text('late_after').notNull().default('08:00'),
  mpesaShortcode: text('mpesa_shortcode').unique(),
  mpesaPasskey: text('mpesa_passkey'),
  mpesaConsumerKey: text('mpesa_consumer_key'),
  mpesaConsumerSecret: text('mpesa_consumer_secret'),
  smsSenderId: text('sms_sender_id'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const users = pgTable('users', {
  id: id(),
  schoolId: uuid('school_id').references(() => schools.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email').unique(),
  phone: text('phone'),
  username: text('username'),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull(),
  tscNumber: text('tsc_number'),
  initials: text('initials'),
  active: boolean('active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('users_school_username').on(t.schoolId, t.username),
  index('users_school_role').on(t.schoolId, t.role),
  index('users_phone').on(t.phone),
]);

// ───────────────────────── Academic structure ─────────────────────────
export const terms = pgTable('terms', {
  id: id(),
  schoolId: schoolRef(),
  year: integer('year').notNull(),
  number: integer('number').notNull(),
  startDate: date('start_date').notNull(),
  endDate: date('end_date').notNull(),
  nextTermOpens: date('next_term_opens'),
  current: boolean('current').notNull().default(false),
}, (t) => [uniqueIndex('terms_school_year_no').on(t.schoolId, t.year, t.number)]);

export const classes = pgTable('classes', {
  id: id(),
  schoolId: schoolRef(),
  name: text('name').notNull(),
  level: integer('level').notNull(),
  curriculum: curriculumEnum('curriculum').notNull().default('EIGHT_FOUR_FOUR'),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('classes_school_name').on(t.schoolId, t.name)]);

export const streams = pgTable('streams', {
  id: id(),
  schoolId: schoolRef(),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  classTeacherId: uuid('class_teacher_id').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('streams_class_name').on(t.classId, t.name)]);

export const subjects = pgTable('subjects', {
  id: id(),
  schoolId: schoolRef(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  curriculum: curriculumEnum('curriculum').notNull().default('EIGHT_FOUR_FOUR'),
  compulsory: boolean('compulsory').notNull().default(false),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('subjects_school_code').on(t.schoolId, t.code, t.curriculum)]);

export const topics = pgTable('topics', {
  id: id(),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  classLevel: integer('class_level'),
  order: integer('order').notNull().default(0),
});

export const teacherSubjects = pgTable('teacher_subjects', {
  id: id(),
  schoolId: schoolRef(),
  teacherId: uuid('teacher_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  streamId: uuid('stream_id').notNull().references(() => streams.id, { onDelete: 'cascade' }),
}, (t) => [uniqueIndex('teacher_subject_stream').on(t.subjectId, t.streamId)]);

// ───────────────────────── People ─────────────────────────
export const students = pgTable('students', {
  id: id(),
  schoolId: schoolRef(),
  admNo: text('adm_no').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  gender: text('gender'),
  dob: date('dob'),
  upi: text('upi'),
  entryScore: doublePrecision('entry_score'),
  streamId: uuid('stream_id').references(() => streams.id, { onDelete: 'set null' }),
  status: text('status').notNull().default('ACTIVE'),
  userId: uuid('user_id').unique().references(() => users.id, { onDelete: 'set null' }),
  biometricPin: text('biometric_pin'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('students_school_adm').on(t.schoolId, t.admNo),
  index('students_school_stream').on(t.schoolId, t.streamId),
]);

export const guardians = pgTable('guardians', {
  id: id(),
  schoolId: schoolRef(),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  email: text('email'),
  relationship: text('relationship'),
  userId: uuid('user_id').unique().references(() => users.id, { onDelete: 'set null' }),
}, (t) => [uniqueIndex('guardians_school_phone').on(t.schoolId, t.phone)]);

export const studentGuardians = pgTable('student_guardians', {
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  guardianId: uuid('guardian_id').notNull().references(() => guardians.id, { onDelete: 'cascade' }),
}, (t) => [primaryKey({ columns: [t.studentId, t.guardianId] })]);

// ───────────────────────── Exams & assessment ─────────────────────────
export type GradeBand = { min: number; max: number; grade: string; points: number; remark: string };

export const gradingScales = pgTable('grading_scales', {
  id: id(),
  schoolId: schoolRef(),
  name: text('name').notNull(),
  curriculum: curriculumEnum('curriculum').notNull(),
  isDefault: boolean('is_default').notNull().default(true),
  bands: jsonb('bands').$type<GradeBand[]>().notNull(),
});

export const exams = pgTable('exams', {
  id: id(),
  schoolId: schoolRef(),
  termId: uuid('term_id').notNull().references(() => terms.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type').notNull().default('ENDTERM'),
  outOf: integer('out_of').notNull().default(100),
  published: boolean('published').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index('exams_school_class').on(t.schoolId, t.classId)]);

export const marks = pgTable('marks', {
  id: id(),
  schoolId: schoolRef(),
  examId: uuid('exam_id').notNull().references(() => exams.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  score: doublePrecision('score'),
  absent: boolean('absent').notNull().default(false),
  teacherId: uuid('teacher_id'),
  clientId: text('client_id'),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('marks_exam_student_subject').on(t.examId, t.studentId, t.subjectId),
  index('marks_school_student').on(t.schoolId, t.studentId),
]);

export const cbcAssessments = pgTable('cbc_assessments', {
  id: id(),
  schoolId: schoolRef(),
  termId: uuid('term_id').notNull().references(() => terms.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  level: text('level').notNull(),
  points: integer('points').notNull(),
  comment: text('comment'),
  teacherId: uuid('teacher_id'),
  createdAt: createdAt(),
}, (t) => [index('cbc_school_student_term').on(t.schoolId, t.studentId, t.termId)]);

// ───────────────────────── Attendance ─────────────────────────
export const attendance = pgTable('attendance', {
  id: id(),
  schoolId: schoolRef(),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  date: date('date').notNull(),
  status: attendanceEnum('status').notNull(),
  source: text('source').notNull().default('MANUAL'),
  timeIn: timestamp('time_in', { withTimezone: true }),
  markedById: uuid('marked_by_id'),
  clientId: text('client_id'),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex('attendance_student_date').on(t.studentId, t.date),
  index('attendance_school_date').on(t.schoolId, t.date),
]);

export const devices = pgTable('devices', {
  id: id(),
  schoolId: schoolRef(),
  name: text('name').notNull(),
  serial: text('serial').notNull().unique(),
  apiKey: text('api_key').notNull().unique(),
  lastSeen: timestamp('last_seen', { withTimezone: true }),
});

// ───────────────────────── Fees ─────────────────────────
export type FeeItem = { name: string; amount: number };

export const feeStructures = pgTable('fee_structures', {
  id: id(),
  schoolId: schoolRef(),
  termId: uuid('term_id').notNull().references(() => terms.id, { onDelete: 'cascade' }),
  classId: uuid('class_id').notNull().references(() => classes.id, { onDelete: 'cascade' }),
  items: jsonb('items').$type<FeeItem[]>().notNull(),
  total: doublePrecision('total').notNull(),
}, (t) => [uniqueIndex('fee_term_class').on(t.termId, t.classId)]);

export const invoices = pgTable('invoices', {
  id: id(),
  schoolId: schoolRef(),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  termId: uuid('term_id').references(() => terms.id, { onDelete: 'set null' }),
  amount: doublePrecision('amount').notNull(),
  description: text('description').notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex('invoice_unique').on(t.studentId, t.termId, t.description)]);

export const payments = pgTable('payments', {
  id: id(),
  schoolId: schoolRef(),
  studentId: uuid('student_id').references(() => students.id, { onDelete: 'set null' }),
  amount: doublePrecision('amount').notNull(),
  method: payMethodEnum('method').notNull(),
  reference: text('reference').unique(),
  phone: text('phone'),
  payerName: text('payer_name'),
  accountRef: text('account_ref'),
  status: payStatusEnum('status').notNull().default('CONFIRMED'),
  receiptNo: text('receipt_no').notNull().unique(),
  raw: jsonb('raw'),
  receivedById: uuid('received_by_id'),
  createdAt: createdAt(),
}, (t) => [index('payments_school_created').on(t.schoolId, t.createdAt)]);

export const stkRequests = pgTable('stk_requests', {
  id: id(),
  schoolId: schoolRef(),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  phone: text('phone').notNull(),
  amount: doublePrecision('amount').notNull(),
  checkoutRequestId: text('checkout_request_id').notNull().unique(),
  status: text('status').notNull().default('PENDING'),
  resultDesc: text('result_desc'),
  createdAt: createdAt(),
});

// ───────────────────────── Messaging ─────────────────────────
export const messages = pgTable('messages', {
  id: id(),
  schoolId: schoolRef(),
  channel: channelEnum('channel').notNull(),
  to: text('to').notNull(),
  body: text('body').notNull(),
  status: text('status').notNull(),
  providerRef: text('provider_ref'),
  error: text('error'),
  sentById: uuid('sent_by_id'),
  createdAt: createdAt(),
}, (t) => [index('messages_school_created').on(t.schoolId, t.createdAt)]);

// ───────────────────────── E-learning ─────────────────────────
export const lessons = pgTable('lessons', {
  id: id(),
  schoolId: schoolRef(),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  classLevel: integer('class_level').notNull(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  videoUrl: text('video_url'),
  attachmentUrl: text('attachment_url'),
  lowData: boolean('low_data').notNull().default(true),
  published: boolean('published').notNull().default(true),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export const lessonProgress = pgTable('lesson_progress', {
  id: id(),
  lessonId: uuid('lesson_id').notNull().references(() => lessons.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  completed: boolean('completed').notNull().default(false),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('progress_lesson_student').on(t.lessonId, t.studentId)]);

export const quizzes = pgTable('quizzes', {
  id: id(),
  schoolId: schoolRef(),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  topicId: uuid('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  lessonId: uuid('lesson_id').references(() => lessons.id, { onDelete: 'set null' }),
  classLevel: integer('class_level').notNull(),
  title: text('title').notNull(),
  timeLimitMin: integer('time_limit_min'),
  published: boolean('published').notNull().default(true),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

export const questions = pgTable('questions', {
  id: id(),
  quizId: uuid('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  answerIndex: integer('answer_index').notNull(),
  explanation: text('explanation'),
  topicId: uuid('topic_id').references(() => topics.id, { onDelete: 'set null' }),
  order: integer('order').notNull().default(0),
});

export const quizAttempts = pgTable('quiz_attempts', {
  id: id(),
  quizId: uuid('quiz_id').notNull().references(() => quizzes.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  answers: jsonb('answers').$type<number[]>().notNull(),
  score: integer('score').notNull(),
  total: integer('total').notNull(),
  createdAt: createdAt(),
});

export const assignments = pgTable('assignments', {
  id: id(),
  schoolId: schoolRef(),
  subjectId: uuid('subject_id').notNull().references(() => subjects.id, { onDelete: 'cascade' }),
  streamId: uuid('stream_id').notNull().references(() => streams.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  instructions: text('instructions').notNull(),
  dueDate: timestamp('due_date', { withTimezone: true }).notNull(),
  maxScore: integer('max_score').notNull().default(100),
  authorId: uuid('author_id'),
  createdAt: createdAt(),
});

export const submissions = pgTable('submissions', {
  id: id(),
  assignmentId: uuid('assignment_id').notNull().references(() => assignments.id, { onDelete: 'cascade' }),
  studentId: uuid('student_id').notNull().references(() => students.id, { onDelete: 'cascade' }),
  text: text('text'),
  fileUrl: text('file_url'),
  score: doublePrecision('score'),
  feedback: text('feedback'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('submission_unique').on(t.assignmentId, t.studentId)]);

// ───────────────────────── Relations (for db.query.*) ─────────────────────────
export const studentsRelations = relations(students, ({ one, many }) => ({
  stream: one(streams, { fields: [students.streamId], references: [streams.id] }),
  guardians: many(studentGuardians),
}));
export const streamsRelations = relations(streams, ({ one, many }) => ({
  class: one(classes, { fields: [streams.classId], references: [classes.id] }),
  classTeacher: one(users, { fields: [streams.classTeacherId], references: [users.id] }),
  students: many(students),
}));
export const classesRelations = relations(classes, ({ many }) => ({ streams: many(streams) }));
export const studentGuardiansRelations = relations(studentGuardians, ({ one }) => ({
  student: one(students, { fields: [studentGuardians.studentId], references: [students.id] }),
  guardian: one(guardians, { fields: [studentGuardians.guardianId], references: [guardians.id] }),
}));
export const guardiansRelations = relations(guardians, ({ many }) => ({ students: many(studentGuardians) }));
export const subjectsRelations = relations(subjects, ({ many }) => ({ topics: many(topics) }));
export const topicsRelations = relations(topics, ({ one }) => ({
  subject: one(subjects, { fields: [topics.subjectId], references: [subjects.id] }),
}));
export const quizzesRelations = relations(quizzes, ({ many, one }) => ({
  questions: many(questions),
  subject: one(subjects, { fields: [quizzes.subjectId], references: [subjects.id] }),
}));
export const questionsRelations = relations(questions, ({ one }) => ({
  quiz: one(quizzes, { fields: [questions.quizId], references: [quizzes.id] }),
}));
export const lessonsRelations = relations(lessons, ({ one }) => ({
  subject: one(subjects, { fields: [lessons.subjectId], references: [subjects.id] }),
  topic: one(topics, { fields: [lessons.topicId], references: [topics.id] }),
}));
export const teacherSubjectsRelations = relations(teacherSubjects, ({ one }) => ({
  teacher: one(users, { fields: [teacherSubjects.teacherId], references: [users.id] }),
  subject: one(subjects, { fields: [teacherSubjects.subjectId], references: [subjects.id] }),
  stream: one(streams, { fields: [teacherSubjects.streamId], references: [streams.id] }),
}));
export const examsRelations = relations(exams, ({ one }) => ({
  class: one(classes, { fields: [exams.classId], references: [classes.id] }),
  term: one(terms, { fields: [exams.termId], references: [terms.id] }),
}));
