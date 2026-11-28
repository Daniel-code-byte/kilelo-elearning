import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '../db/client';
import type { AuthUser } from './auth';

/** Ensures the caller may view this student (staff of the school, linked parent, or the student). */
export async function assertStudentAccess(user: AuthUser, studentId: string) {
  const student = await db.query.students.findFirst({ where: eq(schema.students.id, studentId) });
  if (!student) throw new NotFoundException('Student not found');
  if (user.role === 'SUPER_ADMIN') return student;
  if (student.schoolId !== user.schoolId) throw new ForbiddenException();
  if (user.role === 'STUDENT' && student.userId !== user.sub) throw new ForbiddenException();
  if (user.role === 'PARENT') {
    const g = await db.query.guardians.findFirst({ where: eq(schema.guardians.userId, user.sub) });
    if (!g) throw new ForbiddenException();
    const link = await db.query.studentGuardians.findFirst({
      where: and(eq(schema.studentGuardians.guardianId, g.id), eq(schema.studentGuardians.studentId, studentId)),
    });
    if (!link) throw new ForbiddenException();
  }
  return student;
}

/** Load a row by id and make sure it belongs to the caller's school. */
export async function owned<T extends { schoolId: string }>(row: T | undefined, schoolId: string, what = 'Record'): Promise<T> {
  if (!row || row.schoolId !== schoolId) throw new NotFoundException(`${what} not found`);
  return row;
}

export function randomPin(len = 6) {
  return Array.from({ length: len }, () => Math.floor(Math.random() * 10)).join('');
}

export function receiptNo(prefix = 'KL') {
  const t = Date.now().toString(36).toUpperCase();
  const r = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${t}${r}`;
}
