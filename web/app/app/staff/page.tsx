'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { streamOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Td, useToast } from '@/components/ui';

export default function Staff() {
  const [tab, setTab] = useState<'staff' | 'teaching'>('staff');
  const staff = useApi<any[]>('/staff');
  return (
    <>
      <PageHeader title="Staff" subtitle="Accounts, roles and which teacher handles which subject in each stream." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'staff', label: 'Staff accounts' }, { value: 'teaching', label: 'Teaching assignments' }]} />
      {tab === 'staff' ? <StaffList staff={staff} /> : <Teaching staff={staff.data ?? []} />}
    </>
  );
}

function StaffList({ staff }: { staff: ReturnType<typeof useApi<any[]>> }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', email: '', phone: '', role: 'TEACHER', tscNumber: '' });
  const [err, setErr] = useState('');
  const [created, setCreated] = useState<string | null>(null);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setErr('');
    try {
      const r = await api.post('/staff', { ...f, email: f.email || undefined, phone: f.phone || undefined, tscNumber: f.tscNumber || undefined });
      setOpen(false); setCreated(r.tempPassword ?? null); staff.reload(); setF({ name: '', email: '', phone: '', role: 'TEACHER', tscNumber: '' });
    } catch (e: any) { setErr(e.message); }
  }
  return (
    <Card pad={false} actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add staff</Button>} title="Staff accounts">
      {staff.loading ? <Spinner /> : (
        <Table head={['Name', 'Role', 'Email', 'Phone', 'TSC', 'Status', '']}>
          {staff.data?.map((u) => (
            <tr key={u.id}>
              <Td className="font-medium">{u.name} <span className="text-xs text-slate-400">{u.initials}</span></Td><Td><Badge tone="navy">{u.role}</Badge></Td><Td>{u.email ?? '—'}</Td><Td>{u.phone ?? '—'}</Td><Td>{u.tscNumber ?? '—'}</Td>
              <Td>{u.active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Disabled</Badge>}</Td>
              <Td className="whitespace-nowrap">
                <Button size="sm" variant="ghost" onClick={async () => { const r = await api.post(`/staff/${u.id}/reset-password`); toast(`New password: ${r.tempPassword}`); }}>Reset password</Button>
                <Button size="sm" variant="ghost" onClick={async () => { await api.patch(`/staff/${u.id}`, { active: !u.active }); staff.reload(); }}>{u.active ? 'Disable' : 'Enable'}</Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="Add staff member">
        <form onSubmit={save} className="space-y-3">
          <Field label="Full name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
            <Field label="Phone"><Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="Role"><Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} options={['TEACHER', 'BURSAR', 'PRINCIPAL', 'ADMIN'].map((r) => ({ value: r, label: r }))} /></Field>
            <Field label="TSC number"><Input value={f.tscNumber} onChange={(e) => setF({ ...f, tscNumber: e.target.value })} /></Field>
          </div>
          <ErrorBox>{err}</ErrorBox>
          <Button className="w-full">Create — password is sent by SMS</Button>
        </form>
      </Modal>
      <Modal open={!!created} onClose={() => setCreated(null)} title="Account created">
        <p className="text-sm">Temporary password (also sent by SMS if a phone was given):</p>
        <div className="mt-2 rounded-lg bg-navy-50 p-3 font-mono">{created}</div>
      </Modal>
    </Card>
  );
}

function Teaching({ staff }: { staff: any[] }) {
  const { classes, subjects } = useRefs();
  const toast = useToast();
  const list = useApi<any[]>('/staff/assignments');
  const [f, setF] = useState({ teacherId: '', subjectId: '', streamId: '' });
  const stream = classes.flatMap((c) => c.streams.map((s) => ({ ...s, curriculum: c.curriculum }))).find((s) => s.id === f.streamId);
  async function add() {
    try { await api.post('/staff/assignments', f); toast('Assigned'); list.reload(); } catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <Card pad={false} title="Who teaches what">
      <div className="grid gap-3 border-b p-4 sm:grid-cols-4">
        <Select value={f.streamId} onChange={(e) => setF({ ...f, streamId: e.target.value })} placeholder="Stream" options={streamOptions(classes)} />
        <Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} placeholder="Subject" options={subjects.filter((s) => !stream || s.curriculum === stream.curriculum).map((s) => ({ value: s.id, label: s.name }))} />
        <Select value={f.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })} placeholder="Teacher" options={staff.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))} />
        <Button onClick={add} disabled={!f.teacherId || !f.subjectId || !f.streamId}>Assign</Button>
      </div>
      {list.loading ? <Spinner /> : (
        <Table head={['Stream', 'Subject', 'Teacher', '']} empty={!list.data?.length}>
          {list.data?.sort((a, b) => `${a.stream.class.name}${a.stream.name}${a.subject.code}`.localeCompare(`${b.stream.class.name}${b.stream.name}${b.subject.code}`)).map((a) => (
            <tr key={a.id}><Td>{a.stream.class.name} {a.stream.name}</Td><Td>{a.subject.name}</Td><Td>{a.teacher.name}</Td>
              <Td><Button size="sm" variant="ghost" onClick={async () => { await api.del(`/staff/assignments/${a.id}`); list.reload(); }}><Trash2 className="h-4 w-4" /></Button></Td></tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
