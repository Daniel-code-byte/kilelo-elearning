'use client';
import Link from 'next/link';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '@/lib/hooks';
import { kes } from '@/lib/api';
import { Badge, Card, ErrorBox, PageHeader, Spinner, Stat, gradeTone } from '@/components/ui';

type Dash = {
  term: { year: number; number: number } | null; students: number; staff: number;
  attendanceToday: { marked: number; present: number };
  fees: { billed: number; collected: number; rate: number };
  collections: { day: string; amount: number }[];
  performance: { className: string; exam: string; meanPoints: number; meanGrade: string; deviation: number | null }[];
  messages30d: number;
};

export default function Dashboard() {
  const { data, error, loading } = useApi<Dash>('/analytics/dashboard');
  const risk = useApi<any[]>('/analytics/at-risk');
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox>{error}</ErrorBox>;
  const attRate = data.attendanceToday.marked ? Math.round((data.attendanceToday.present / data.attendanceToday.marked) * 100) : null;

  return (
    <>
      <PageHeader title="Dashboard" subtitle={data.term ? `Term ${data.term.number}, ${data.term.year}` : 'No term set'} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active students" value={data.students.toLocaleString()} hint={`${data.staff} staff`} />
        <Stat label="Attendance today" value={attRate === null ? '—' : `${attRate}%`} hint={`${data.attendanceToday.present} of ${data.attendanceToday.marked} marked`} />
        <Stat label="Fees collected this term" value={kes(data.fees.collected)} hint={`${data.fees.rate}% of ${kes(data.fees.billed)}`} accent />
        <Stat label="At-risk learners" value={risk.data?.length ?? '…'} hint={<Link href="/app/at-risk" className="underline">View list</Link>} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Collections — last 14 days" className="lg:col-span-2">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.collections}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F8" vertical={false} />
                <XAxis dataKey="day" tickFormatter={(d) => d.slice(5)} fontSize={11} stroke="#94A3B8" />
                <YAxis fontSize={11} stroke="#94A3B8" tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                <Tooltip formatter={(v: number) => kes(v)} labelFormatter={(l) => new Date(l).toDateString()} />
                <Bar dataKey="amount" fill="#C8961E" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Latest exam by class">
          {data.performance.length === 0 && <p className="text-sm text-slate-500">No exam results yet.</p>}
          <ul className="space-y-3">
            {data.performance.map((p) => (
              <li key={p.className} className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-navy-900">{p.className}</div>
                  <div className="text-xs text-slate-500">{p.exam} • {p.meanPoints.toFixed(3)} pts</div>
                </div>
                <div className="text-right">
                  <Badge tone={gradeTone(p.meanGrade)}>{p.meanGrade}</Badge>
                  {p.deviation !== null && (
                    <div className={`mt-1 text-xs font-medium ${p.deviation >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{p.deviation >= 0 ? '+' : ''}{p.deviation.toFixed(2)}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Needs attention" actions={<Link href="/app/at-risk" className="text-sm text-navy-700 underline">All</Link>}>
          {!risk.data?.length && <p className="text-sm text-slate-500">No learners flagged.</p>}
          <ul className="divide-y">
            {risk.data?.slice(0, 6).map((r) => (
              <li key={r.studentId} className="flex items-start justify-between gap-3 py-2">
                <div>
                  <Link href={`/app/students/${r.studentId}`} className="font-medium text-navy-900 hover:underline">{r.name}</Link>
                  <div className="text-xs text-slate-500">{r.className} {r.stream} • {r.reasons.join(' • ')}</div>
                </div>
                <Badge tone={r.level === 'HIGH' ? 'red' : r.level === 'MEDIUM' ? 'amber' : 'slate'}>{r.level}</Badge>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Quick actions">
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              ['/app/exams', 'Enter marks'], ['/app/attendance', 'Take attendance'], ['/app/fees', 'Record payment'],
              ['/app/messages', 'SMS parents'], ['/app/elearning', 'Add a lesson'], ['/app/imports', 'Import from Excel'],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="rounded-lg border border-navy-50 px-4 py-3 font-medium text-navy-900 hover:border-gold-400 hover:bg-gold-50">{label}</Link>
            ))}
          </div>
          <p className="mt-4 text-xs text-slate-500">{data.messages30d} messages sent in the last 30 days.</p>
        </Card>
      </div>
    </>
  );
}
