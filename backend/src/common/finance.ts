import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';

/** Billed, paid and balance per student (all-time, so arrears carry forward). */
export async function balances(schoolId: string, studentIds?: string[]) {
  if (studentIds && !studentIds.length) return new Map<string, { billed: number; paid: number; balance: number }>();
  const inv = await db.select({ studentId: schema.invoices.studentId, total: sql<number>`coalesce(sum(${schema.invoices.amount}),0)::float` })
    .from(schema.invoices)
    .where(studentIds ? and(eq(schema.invoices.schoolId, schoolId), inArray(schema.invoices.studentId, studentIds)) : eq(schema.invoices.schoolId, schoolId))
    .groupBy(schema.invoices.studentId);
  const pay = await db.select({ studentId: schema.payments.studentId, total: sql<number>`coalesce(sum(${schema.payments.amount}),0)::float` })
    .from(schema.payments)
    .where(and(
      eq(schema.payments.schoolId, schoolId), eq(schema.payments.status, 'CONFIRMED'),
      ...(studentIds ? [inArray(schema.payments.studentId, studentIds)] : []),
    ))
    .groupBy(schema.payments.studentId);
  const out = new Map<string, { billed: number; paid: number; balance: number }>();
  for (const r of inv) out.set(r.studentId, { billed: r.total, paid: 0, balance: r.total });
  for (const r of pay) {
    if (!r.studentId) continue;
    const e = out.get(r.studentId) ?? { billed: 0, paid: 0, balance: 0 };
    e.paid = r.total;
    e.balance = e.billed - e.paid;
    out.set(r.studentId, e);
  }
  return out;
}

export async function currentTerm(schoolId: string) {
  return (await db.query.terms.findFirst({ where: and(eq(schema.terms.schoolId, schoolId), eq(schema.terms.current, true)) }))
    ?? (await db.query.terms.findFirst({ where: eq(schema.terms.schoolId, schoolId), orderBy: (t, { desc }) => [desc(t.year), desc(t.number)] }));
}
