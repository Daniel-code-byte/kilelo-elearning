import { Controller, ForbiddenException, Get, Module, Param } from '@nestjs/common';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, Roles } from '../common/auth';
import { assertStudentAccess } from '../common/access';
import { balances, currentTerm } from '../common/finance';
import { AnalyticsModule, AnalyticsService } from './analytics.module';

/** Parent & student portal. */
@Controller('portal')
export class PortalController {
  constructor(private analytics: AnalyticsService) {}

  @Get('children') @Roles('PARENT', 'STUDENT')
  async children(@CurrentUser() u: AuthUser) {
    let ids: string[] = [];
    if (u.role === 'STUDENT') {
      const s = await db.query.students.findFirst({ where: eq(schema.students.userId, u.sub) });
      ids = s ? [s.id] : [];
    } else {
      const g = await db.query.guardians.findFirst({ where: eq(schema.guardians.userId, u.sub) });
      if (!g) throw new ForbiddenException('No guardian profile');
      ids = (await db.select().from(schema.studentGuardians).where(eq(schema.studentGuardians.guardianId, g.id))).map((l) => l.studentId);
    }
    if (!ids.length) return [];
    const rows = await db.query.students.findMany({ where: inArray(schema.students.id, ids), with: { stream: { with: { class: true } } } });
    const bal = await balances(rows[0].schoolId, ids);
    return rows.map((s) => ({
      id: s.id, admNo: s.admNo, name: `${s.firstName} ${s.lastName}`, gender: s.gender, className: s.stream?.class.name ?? null,
      stream: s.stream?.name ?? null, classLevel: s.stream?.class.level ?? null, feeBalance: bal.get(s.id)?.balance ?? 0,
    }));
  }

  /** Everything a parent wants on one screen. */
  @Get('student/:id')
  async summary(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const st = await assertStudentAccess(u, id);
    const staff = !['PARENT', 'STUDENT'].includes(u.role);
    const trendAll = await this.analytics.studentTrend(st.schoolId, id);
    const published = trendAll.length
      ? new Set((await db.select({ id: schema.exams.id }).from(schema.exams)
          .where(and(inArray(schema.exams.id, trendAll.map((t) => t.examId)), eq(schema.exams.published, true)))).map((e) => e.id))
      : new Set<string>();
    const trend = staff ? trendAll : trendAll.filter((t) => published.has(t.examId));
    const latest = trend[trend.length - 1];
    const latestResult = latest ? (await this.analytics.studentExam(st.schoolId, latest.examId, id)).result : null;

    const term = await currentTerm(st.schoolId);
    const [att] = term ? await db.select({
      days: sql<number>`count(*)::int`,
      present: sql<number>`count(*) filter (where ${schema.attendance.status} in ('PRESENT','LATE'))::int`,
      absent: sql<number>`count(*) filter (where ${schema.attendance.status} = 'ABSENT')::int`,
    }).from(schema.attendance).where(and(eq(schema.attendance.studentId, id), gte(schema.attendance.date, term.startDate))) : [null];
    const fees = (await balances(st.schoolId, [id])).get(id) ?? { billed: 0, paid: 0, balance: 0 };
    const recommendations = await this.analytics.recommendations(st.schoolId, id);
    const full = await db.query.students.findFirst({ where: eq(schema.students.id, id), with: { stream: { with: { class: true } } } });
    return {
      student: { id: st.id, admNo: st.admNo, name: `${st.firstName} ${st.lastName}`, className: full?.stream?.class.name, stream: full?.stream?.name },
      term, trend, latest: latestResult ? { examId: latest!.examId, exam: latest!.exam, ...latestResult } : null,
      attendance: att ? { ...att, rate: att.days ? Math.round((att.present / att.days) * 1000) / 10 : null } : null,
      fees, recommendations,
    };
  }
}

@Module({ imports: [AnalyticsModule], controllers: [PortalController] })
export class PortalModule {}
