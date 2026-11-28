'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileDown, Smartphone } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate, getSession, kes } from '@/lib/api';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, Spinner, Stat, Table, Td, gradeTone, useToast } from '@/components/ui';

export default function StudentPortal() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const sum = useApi<any>(`/portal/student/${id}`);
  const fees = useApi<any>(`/fees/student/${id}`);
  const [pay, setPay] = useState(false);
  if (sum.loading) return <Spinner />;
  if (sum.error) return <ErrorBox>{sum.error}</ErrorBox>;
  const s = sum.data;
  const student = getSession()?.user.role === 'STUDENT';

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-navy-900">{s.student.name}</h1>
        <p className="text-sm text-slate-500">{s.student.admNo} • {s.student.className} {s.student.stream}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Mean grade" value={s.latest?.meanGrade ?? '—'} hint={s.latest?.exam} accent />
        <Stat label="Position" value={s.latest ? `${s.latest.streamPosition}/${s.latest.streamSize}` : '—'} hint={s.latest ? `Overall ${s.latest.classPosition}/${s.latest.classSize}` : ''} />
        <Stat label="Attendance" value={s.attendance?.rate != null ? `${s.attendance.rate}%` : '—'} hint={s.attendance ? `${s.attendance.absent} days absent` : 'this term'} />
        <Stat label="Fee balance" value={kes(s.fees.balance)} />
      </div>

      {s.trend.length > 1 && (
        <Card title="Progress">
          <div className="h-48"><ResponsiveContainer><LineChart data={s.trend}><CartesianGrid stroke="#EEF2F8" vertical={false} /><XAxis dataKey="exam" fontSize={10} /><YAxis domain={[0, 12]} fontSize={10} /><Tooltip />
            <Line dataKey="meanPoints" stroke="#C8961E" strokeWidth={3} dot={{ r: 4, fill: '#0B1F3A' }} /></LineChart></ResponsiveContainer></div>
        </Card>
      )}

      {s.latest ? (
        <Card title={s.latest.exam} pad={false} actions={<Button size="sm" variant="outline" onClick={() => api.open(`/reports/exam/${s.latest.examId}/student/${id}`).catch((e) => toast(e.message, 'err'))}><FileDown className="h-4 w-4" />Report form</Button>}>
          <Table head={['Subject', 'Score', 'Grade', 'Remark']}>
            {s.latest.subjects.map((x: any) => <tr key={x.subjectId}><Td>{x.name}</Td><Td>{x.absent ? 'ABS' : x.score}</Td><Td><Badge tone={gradeTone(x.grade)}>{x.grade}</Badge></Td><Td className="text-xs text-slate-500">{x.remark}</Td></tr>)}
          </Table>
          {s.latest.deviation !== null && <p className="p-4 text-sm">Change since last exam: <b className={s.latest.deviation >= 0 ? 'text-emerald-600' : 'text-red-600'}>{s.latest.deviation >= 0 ? '+' : ''}{s.latest.deviation.toFixed(2)} points</b></p>}
        </Card>
      ) : <Card><p className="text-sm text-slate-500">No published results yet.</p></Card>}

      {(s.recommendations.weakTopics.length > 0 || s.recommendations.lessons.length > 0) && (
        <Card title="Recommended revision">
          {s.recommendations.weakTopics.map((t: any) => <div key={t.id} className="text-sm">• Needs work: <b>{t.name}</b> ({t.subject}, {t.accuracy}% in quizzes)</div>)}
          <div className="mt-2 space-y-1">
            {s.recommendations.lessons.map((l: any) => student ? <Link key={l.id} href={`/portal/lesson/${l.id}`} className="block text-sm text-navy-700 underline">📘 {l.title}</Link> : <div key={l.id} className="text-sm">📘 {l.title}</div>)}
            {s.recommendations.quizzes.map((q: any) => student ? <Link key={q.id} href={`/portal/quiz/${q.id}`} className="block text-sm text-navy-700 underline">📝 {q.title}</Link> : <div key={q.id} className="text-sm">📝 {q.title}</div>)}
          </div>
        </Card>
      )}

      <Card title="Fees" actions={!student && fees.data?.balance > 0 && <Button size="sm" variant="gold" onClick={() => setPay(true)}><Smartphone className="h-4 w-4" />Pay with M-Pesa</Button>}>
        <div className="grid grid-cols-3 gap-3 text-center text-sm">
          <div><div className="text-xs text-slate-500">Billed</div><div className="font-semibold">{kes(fees.data?.billed)}</div></div>
          <div><div className="text-xs text-slate-500">Paid</div><div className="font-semibold text-emerald-600">{kes(fees.data?.paid)}</div></div>
          <div><div className="text-xs text-slate-500">Balance</div><div className="font-semibold text-red-600">{kes(fees.data?.balance)}</div></div>
        </div>
        {fees.data?.paybill && <p className="mt-3 rounded-lg bg-navy-50 p-3 text-xs">Or pay via <b>Paybill {fees.data.paybill}</b>, Account <b>{fees.data.account}</b>.</p>}
        <div className="mt-3 divide-y text-sm">
          {fees.data?.payments.slice(0, 5).map((p: any) => (
            <div key={p.id} className="flex justify-between py-2"><span>{fmtDate(p.createdAt)} • {p.method}</span><span className="font-medium">{kes(p.amount)} <button className="ml-2 text-xs underline" onClick={() => api.open(`/reports/fees/receipt/${p.id}`)}>receipt</button></span></div>
          ))}
        </div>
      </Card>
      <PayModal open={pay} onClose={() => setPay(false)} studentId={id} balance={fees.data?.balance ?? 0} onPaid={() => { fees.reload(); sum.reload(); }} />
    </div>
  );
}

function PayModal({ open, onClose, studentId, balance, onPaid }: { open: boolean; onClose: () => void; studentId: string; balance: number; onPaid: () => void }) {
  const toast = useToast();
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  async function go() {
    setBusy(true); setErr('');
    try {
      const r = await api.post('/fees/mpesa/stk', { studentId, phone, amount: Number(amount) });
      if (r.simulated) { toast('Payment received (demo mode)'); onPaid(); onClose(); return; }
      toast('Check your phone and enter your M-Pesa PIN');
      for (let i = 0; i < 20; i++) {
        await new Promise((res) => setTimeout(res, 3000));
        const st = await api.get(`/fees/mpesa/stk/${r.checkoutRequestId}`);
        if (st.status === 'SUCCESS') { toast('Payment received. Thank you!'); onPaid(); onClose(); return; }
        if (st.status === 'FAILED') { setErr(st.resultDesc ?? 'Payment failed'); return; }
      }
      setErr('Still waiting for M-Pesa. The balance will update once the payment arrives.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Pay with M-Pesa">
      <div className="space-y-3">
        <Field label="M-Pesa phone number"><Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" /></Field>
        <Field label={`Amount (balance ${kes(balance)})`}><Input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <ErrorBox>{err}</ErrorBox>
        <Button className="w-full" variant="gold" loading={busy} disabled={!phone || !amount} onClick={go}>Send payment request</Button>
      </div>
    </Modal>
  );
}
