'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, getSession, isManager } from '@/lib/api';
import { streamOptions, useRefs } from '@/components/RefData';
import { Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, useToast } from '@/components/ui';

export default function Students() {
  const { classes } = useRefs();
  const [q, setQ] = useState('');
  const [streamId, setStream] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const { data, loading, error, reload } = useApi<{ total: number; items: any[] }>(`/students?q=${encodeURIComponent(q)}&streamId=${streamId}&status=${status}&size=500`);
  const [open, setOpen] = useState(false);
  const manager = isManager(getSession()?.user.role);

  return (
    <>
      <PageHeader title="Students" subtitle={data ? `${data.total} students` : undefined}
        actions={manager && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add student</Button>} />
      <Card pad={false}>
        <div className="flex flex-wrap gap-3 border-b border-navy-50 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input className="pl-9" placeholder="Search name or admission number" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select className="w-52" value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="All streams" options={streamOptions(classes)} />
          <Select className="w-40" value={status} onChange={(e) => setStatus(e.target.value)} options={['ACTIVE', 'LEFT', 'GRADUATED', 'SUSPENDED', 'ALL'].map((s) => ({ value: s, label: s }))} />
        </div>
        {loading ? <Spinner /> : error ? <div className="p-4"><ErrorBox>{error}</ErrorBox></div> : (
          <Table head={['Adm No', 'Name', 'Gender', 'Class', 'Status']} empty={!data?.items.length}>
            {data?.items.map((s) => (
              <tr key={s.id} className="hover:bg-navy-50/50">
                <Td className="font-mono text-xs">{s.admNo}</Td>
                <Td><Link href={`/app/students/${s.id}`} className="font-medium text-navy-900 hover:underline">{s.firstName} {s.lastName}</Link></Td>
                <Td>{s.gender ?? '—'}</Td>
                <Td>{s.className ? `${s.className} ${s.stream}` : '—'}</Td>
                <Td>{s.status}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <AddStudent open={open} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); reload(); }} />
    </>
  );
}

function AddStudent({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { classes } = useRefs();
  const toast = useToast();
  const blank = { admNo: '', firstName: '', lastName: '', gender: 'F', streamId: '', upi: '', entryScore: '', gName: '', gPhone: '', gRel: 'Parent' };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api.post('/students', {
        admNo: f.admNo, firstName: f.firstName, lastName: f.lastName, gender: f.gender, streamId: f.streamId || undefined, upi: f.upi || undefined,
        entryScore: f.entryScore ? Number(f.entryScore) : undefined,
        guardians: f.gPhone ? [{ name: f.gName || 'Parent', phone: f.gPhone, relationship: f.gRel }] : [],
      });
      toast('Student added'); setF(blank); onSaved();
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Add student" wide>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-3">
        <Field label="Admission no."><Input required value={f.admNo} onChange={set('admNo')} /></Field>
        <Field label="First name"><Input required value={f.firstName} onChange={set('firstName')} /></Field>
        <Field label="Last name"><Input required value={f.lastName} onChange={set('lastName')} /></Field>
        <Field label="Gender"><Select value={f.gender} onChange={set('gender')} options={[{ value: 'F', label: 'Female' }, { value: 'M', label: 'Male' }]} /></Field>
        <Field label="Stream"><Select value={f.streamId} onChange={set('streamId')} placeholder="Select…" options={streamOptions(classes)} /></Field>
        <Field label="UPI / Assessment no."><Input value={f.upi} onChange={set('upi')} /></Field>
        <Field label="Entry marks (KCPE/KPSEA)"><Input type="number" value={f.entryScore} onChange={set('entryScore')} /></Field>
        <div className="sm:col-span-3 border-t pt-3 text-sm font-semibold text-navy-900">Parent / guardian</div>
        <Field label="Name"><Input value={f.gName} onChange={set('gName')} /></Field>
        <Field label="Phone"><Input value={f.gPhone} onChange={set('gPhone')} placeholder="07XX XXX XXX" /></Field>
        <Field label="Relationship"><Input value={f.gRel} onChange={set('gRel')} /></Field>
        <div className="sm:col-span-3"><ErrorBox>{err}</ErrorBox></div>
        <div className="sm:col-span-3 flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button loading={busy}>Save</Button></div>
      </form>
    </Modal>
  );
}
