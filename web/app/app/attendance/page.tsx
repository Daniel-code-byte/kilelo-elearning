'use client';
import { useEffect, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Fingerprint } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, getSession, isManager, todayKE } from '@/lib/api';
import { streamOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Td, useToast } from '@/components/ui';

type S = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
const tone: Record<S, any> = { PRESENT: 'green', ABSENT: 'red', LATE: 'amber', EXCUSED: 'slate' };

export default function Attendance() {
  const [tab, setTab] = useState<'register' | 'summary' | 'devices'>('register');
  const manager = isManager(getSession()?.user.role);
  return (
    <>
      <PageHeader title="Attendance" subtitle="Daily registers, biometric gate punches and SMS alerts for absent learners." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'register', label: 'Register' }, { value: 'summary', label: 'Summary' }, ...(manager ? [{ value: 'devices' as const, label: 'Biometric devices' }] : [])]} />
      {tab === 'register' && <Register />}
      {tab === 'summary' && <Summary />}
      {tab === 'devices' && <Devices />}
    </>
  );
}

function Register() {
  const { classes } = useRefs();
  const toast = useToast();
  const [streamId, setStream] = useState('');
  const [date, setDate] = useState(todayKE());
  const reg = useApi<any[]>(streamId ? `/attendance?streamId=${streamId}&date=${date}` : null);
  const [vals, setVals] = useState<Record<string, S>>({});
  const [notify, setNotify] = useState(true);
  useEffect(() => { if (reg.data) setVals(Object.fromEntries(reg.data.map((r) => [r.studentId, (r.status ?? 'PRESENT') as S]))); }, [reg.data]);
  async function save() {
    try {
      const r = await api.post('/attendance', { date, notifyAbsent: notify, entries: Object.entries(vals).map(([studentId, status]) => ({ studentId, status })) });
      toast(`Saved ${r.saved}${r.notified ? `, ${r.notified} parents notified` : ''}`); reg.reload();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  const counts = Object.values(vals).reduce((a, s) => ({ ...a, [s]: (a[s] ?? 0) + 1 }), {} as Record<string, number>);
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Stream"><Select className="w-52" value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="Select…" options={streamOptions(classes)} /></Field>
        <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        {reg.data && <div className="ml-auto flex gap-2 text-xs">{(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as S[]).map((s) => <Badge key={s} tone={tone[s]}>{s} {counts[s] ?? 0}</Badge>)}</div>}
      </div>
      {!streamId ? <Empty>Choose a stream.</Empty> : reg.loading ? <Spinner /> : (
        <>
          <Table head={['Adm', 'Name', 'Status', 'Source']}>
            {reg.data?.map((r) => (
              <tr key={r.studentId}>
                <Td className="font-mono text-xs">{r.admNo}</Td><Td>{r.name}</Td>
                <Td><div className="flex gap-1">{(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as S[]).map((s) => (
                  <button key={s} onClick={() => setVals({ ...vals, [r.studentId]: s })} className={`rounded px-2 py-1 text-xs font-medium ${vals[r.studentId] === s ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{s[0] + s.slice(1).toLowerCase()}</button>
                ))}</div></Td>
                <Td className="text-xs text-slate-500">{r.source ?? ''}{r.timeIn ? ` ${new Date(r.timeIn).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}` : ''}</Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4 flex items-center justify-end gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />SMS parents of absent learners</label>
            <Button onClick={save}>Save register</Button>
          </div>
        </>
      )}
    </Card>
  );
}

function Summary() {
  const { classes } = useRefs();
  const [streamId, setStream] = useState('');
  const [from, setFrom] = useState(todayKE().slice(0, 8) + '01');
  const [to, setTo] = useState(todayKE());
  const trend = useApi<any[]>('/attendance/trend?days=30');
  const sum = useApi<any[]>(`/attendance/summary?from=${from}&to=${to}&streamId=${streamId}`);
  return (
    <div className="space-y-6">
      <Card title="School attendance — last 30 days">
        <div className="h-48"><ResponsiveContainer><AreaChart data={(trend.data ?? []).map((d) => ({ ...d, rate: d.marked ? Math.round((d.present / d.marked) * 100) : 0 }))}>
          <CartesianGrid stroke="#EEF2F8" vertical={false} /><XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} fontSize={11} /><YAxis domain={[0, 100]} fontSize={11} unit="%" /><Tooltip />
          <Area dataKey="rate" stroke="#0B1F3A" fill="#C8961E" fillOpacity={0.25} strokeWidth={2} /></AreaChart></ResponsiveContainer></div>
      </Card>
      <Card pad={false}>
        <div className="flex flex-wrap gap-3 border-b p-4">
          <Select className="w-52" value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="All streams" options={streamOptions(classes)} />
          <Input type="date" className="w-44" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" className="w-44" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {sum.loading ? <Spinner /> : (
          <Table head={['Adm', 'Name', 'Days', 'Present', 'Late', 'Absent', 'Rate']} empty={!sum.data?.length}>
            {sum.data?.map((r) => <tr key={r.studentId}><Td className="font-mono text-xs">{r.admNo}</Td><Td>{r.name}</Td><Td>{r.days}</Td><Td>{r.present}</Td><Td>{r.late}</Td><Td>{r.absent}</Td>
              <Td><Badge tone={r.rate >= 90 ? 'green' : r.rate >= 80 ? 'amber' : 'red'}>{r.rate}%</Badge></Td></tr>)}
          </Table>
        )}
      </Card>
    </div>
  );
}

function Devices() {
  const toast = useToast();
  const devs = useApi<any[]>('/attendance/devices');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', serial: '' });
  return (
    <Card title="Fingerprint / face devices" actions={<Button size="sm" onClick={() => setOpen(true)}><Fingerprint className="h-4 w-4" />Add device</Button>}>
      <p className="mb-4 text-sm text-slate-600">Each device (e.g. ZKTeco K40) gets an API key. A small bridge on the school PC reads punches and posts them to
        <code className="mx-1 rounded bg-navy-50 px-1">POST /api/attendance/device/push</code> with header <code className="rounded bg-navy-50 px-1">x-device-key</code>. A learner’s device PIN matches their biometric PIN or admission number. Punches after the school’s late time are marked Late.</p>
      <Table head={['Name', 'Serial', 'API key', 'Last seen', '']} empty={!devs.data?.length}>
        {devs.data?.map((d) => (
          <tr key={d.id}><Td>{d.name}</Td><Td>{d.serial}</Td><Td className="font-mono text-xs">{d.apiKey}</Td><Td>{d.lastSeen ? new Date(d.lastSeen).toLocaleString() : 'never'}</Td>
            <Td><Button size="sm" variant="ghost" onClick={async () => { await api.del(`/attendance/devices/${d.id}`); devs.reload(); }}>Remove</Button></Td></tr>
        ))}
      </Table>
      <Modal open={open} onClose={() => setOpen(false)} title="Add device">
        <div className="space-y-3">
          <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Main gate" /></Field>
          <Field label="Serial number"><Input value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} /></Field>
          <Button className="w-full" onClick={async () => { try { await api.post('/attendance/devices', f); setOpen(false); devs.reload(); } catch (e: any) { toast(e.message, 'err'); } }}>Create</Button>
        </div>
      </Modal>
    </Card>
  );
}
