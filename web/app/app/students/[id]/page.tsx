'use client';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { KeyRound, FileText, Trash2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate, getSession, isManager, kes } from '@/lib/api';
import { streamOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Stat, Table, Td, gradeTone, useToast } from '@/components/ui';

export default function StudentPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { classes } = useRefs();
  const st = useApi<any>(`/students/${id}`);
  const summary = useApi<any>(`/portal/student/${id}`);
  const fees = useApi<any>(`/fees/student/${id}`);
  const [cred, setCred] = useState<{ login: string; pin: string } | null>(null);
  const [gOpen, setGOpen] = useState(false);
  const manager = isManager(getSession()?.user.role);

  if (st.loading) return <Spinner />;
  if (st.error) return <ErrorBox>{st.error}</ErrorBox>;
  const s = st.data;
  const sum = summary.data;

  async function access() {
    try { setCred(await api.post(`/students/${id}/portal-access`)); } catch (e: any) { toast(e.message, 'err'); }
  }
  async function parentAccess(gid: string) {
    try { const r = await api.post(`/students/guardians/${gid}/portal-access`); toast(`PIN sent by SMS (${r.pin})`); } catch (e: any) { toast(e.message, 'err'); }
  }
  async function move(streamId: string) {
    await api.patch(`/students/${id}`, { streamId }); toast('Moved'); st.reload();
  }
  async function unlink(gid: string) {
    await api.del(`/students/${id}/guardians/${gid}`); st.reload();
  }

  return (
    <>
      <PageHeader title={`${s.firstName} ${s.lastName}`} subtitle={`Adm ${s.admNo} • ${s.stream ? `${s.stream.class.name} ${s.stream.name}` : 'No stream'} • ${s.status}`}
        actions={<>
          {manager && <Button variant="outline" onClick={access}><KeyRound className="h-4 w-4" />Student login</Button>}
          <Button variant="outline" onClick={() => api.open(`/reports/fees/statement/${id}`).catch((e) => toast(e.message, 'err'))}><FileText className="h-4 w-4" />Fee statement</Button>
        </>} />

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Latest mean" value={sum?.latest ? sum.latest.meanGrade : '—'} hint={sum?.latest ? `${sum.latest.exam} • ${sum.latest.meanPoints} pts` : ''} accent />
        <Stat label="Position" value={sum?.latest ? `${sum.latest.streamPosition}/${sum.latest.streamSize}` : '—'} hint={sum?.latest ? `Overall ${sum.latest.classPosition}/${sum.latest.classSize}` : ''} />
        <Stat label="Attendance (term)" value={sum?.attendance?.rate != null ? `${sum.attendance.rate}%` : '—'} hint={sum?.attendance ? `${sum.attendance.absent} days absent` : ''} />
        <Stat label="Fee balance" value={kes(fees.data?.balance)} hint={`Paid ${kes(fees.data?.paid)}`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card title="Performance trend" className="lg:col-span-2">
          {sum?.trend?.length ? (
            <div className="h-60">
              <ResponsiveContainer>
                <LineChart data={sum.trend}>
                  <CartesianGrid stroke="#EEF2F8" vertical={false} />
                  <XAxis dataKey="exam" fontSize={11} stroke="#94A3B8" />
                  <YAxis domain={[0, 12]} fontSize={11} stroke="#94A3B8" />
                  <Tooltip />
                  <Line dataKey="meanPoints" stroke="#C8961E" strokeWidth={3} dot={{ r: 4, fill: '#0B1F3A' }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-slate-500">No exams yet.</p>}
        </Card>
        <Card title="Guardians" actions={manager && <Button size="sm" variant="outline" onClick={() => setGOpen(true)}>Add</Button>}>
          {!s.guardians.length && <p className="text-sm text-slate-500">No guardian recorded.</p>}
          <ul className="space-y-3">
            {s.guardians.map((g: any) => (
              <li key={g.id} className="flex items-center justify-between gap-2">
                <div><div className="font-medium">{g.name}</div><div className="text-xs text-slate-500">0{g.phone.slice(3)} • {g.relationship ?? 'Guardian'} {g.userId && <Badge tone="green">portal</Badge>}</div></div>
                {manager && <div className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => parentAccess(g.id)} title="Send parent login"><KeyRound className="h-4 w-4" /></Button>
                  <Button size="sm" variant="ghost" onClick={() => unlink(g.id)} title="Remove"><Trash2 className="h-4 w-4" /></Button>
                </div>}
              </li>
            ))}
          </ul>
          {manager && (
            <div className="mt-5 border-t pt-4">
              <Field label="Move to stream">
                <Select value={s.streamId ?? ''} onChange={(e) => move(e.target.value)} placeholder="—" options={streamOptions(classes)} />
              </Field>
            </div>
          )}
        </Card>
      </div>

      {sum?.latest && (
        <Card title={`${sum.latest.exam} results`} className="mt-6" pad={false}
          actions={<Button size="sm" variant="outline" onClick={() => api.open(`/reports/exam/${sum.latest.examId}/student/${id}`).catch((e) => toast(e.message, 'err'))}>Report form</Button>}>
          <Table head={['Subject', 'Score', 'Grade', 'Points', 'Position', 'Teacher']}>
            {sum.latest.subjects.map((x: any) => (
              <tr key={x.subjectId}><Td>{x.name}</Td><Td>{x.absent ? 'ABS' : x.score}</Td><Td><Badge tone={gradeTone(x.grade)}>{x.grade}</Badge></Td><Td>{x.points}</Td><Td>{x.subjectPosition ?? '—'}</Td><Td>{x.teacher ?? ''}</Td></tr>
            ))}
          </Table>
        </Card>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Learning recommendations">
          {sum?.recommendations.weakTopics.length ? (
            <ul className="mb-3 space-y-1 text-sm">{sum.recommendations.weakTopics.map((t: any) => <li key={t.id}>• {t.subject}: <b>{t.name}</b> ({t.accuracy}% correct)</li>)}</ul>
          ) : null}
          {sum?.recommendations.lessons.length ? (
            <div className="text-sm"><div className="mb-1 font-medium">Suggested lessons</div>{sum.recommendations.lessons.map((l: any) => <div key={l.id}>📘 {l.title}</div>)}</div>
          ) : <p className="text-sm text-slate-500">No recommendations yet.</p>}
        </Card>
        <Card title="Payments" pad={false}>
          <Table head={['Date', 'Amount', 'Method', 'Ref', '']} empty={!fees.data?.payments.length}>
            {fees.data?.payments.slice(0, 8).map((p: any) => (
              <tr key={p.id}><Td>{fmtDate(p.createdAt)}</Td><Td>{kes(p.amount)}</Td><Td>{p.method}</Td><Td className="font-mono text-xs">{p.reference ?? p.receiptNo}</Td>
                <Td><button className="text-xs underline" onClick={() => api.open(`/reports/fees/receipt/${p.id}`)}>Receipt</button></Td></tr>
            ))}
          </Table>
        </Card>
      </div>

      <Modal open={!!cred} onClose={() => setCred(null)} title="Student login created">
        <p className="text-sm">Give these details to the student. They log in under the <b>Student</b> tab.</p>
        <div className="mt-3 rounded-lg bg-navy-50 p-4 font-mono text-sm">Admission no: {cred?.login}<br />PIN: {cred?.pin}<br />School code: {getSession()?.school?.code}</div>
      </Modal>
      <AddGuardian open={gOpen} id={id} onClose={() => setGOpen(false)} onSaved={() => { setGOpen(false); st.reload(); }} />
    </>
  );
}

function AddGuardian({ open, id, onClose, onSaved }: { open: boolean; id: string; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: '', phone: '', relationship: 'Parent' });
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    try { await api.post(`/students/${id}/guardians`, f); onSaved(); } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Add guardian">
      <form onSubmit={save} className="space-y-3">
        <Field label="Name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone"><Input required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Relationship"><Input value={f.relationship} onChange={(e) => setF({ ...f, relationship: e.target.value })} /></Field>
        <ErrorBox>{err}</ErrorBox>
        <Button className="w-full">Save</Button>
      </form>
    </Modal>
  );
}
