'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate, getSession, isManager } from '@/lib/api';
import { classOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Table, Td, useToast } from '@/components/ui';

export default function Exams() {
  const { classes, terms } = useRefs();
  const [classId, setClassId] = useState('');
  const [termId, setTermId] = useState('');
  const { data, loading, error, reload } = useApi<any[]>(`/exams?classId=${classId}&termId=${termId}`);
  const [open, setOpen] = useState(false);
  const manager = isManager(getSession()?.user.role);

  return (
    <>
      <PageHeader title="Exams & Analysis" subtitle="Enter marks, analyse results, print report forms and merit lists."
        actions={manager && <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New exam</Button>} />
      <Card pad={false}>
        <div className="flex flex-wrap gap-3 border-b border-navy-50 p-4">
          <Select className="w-48" value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="All classes" options={classOptions(classes)} />
          <Select className="w-48" value={termId} onChange={(e) => setTermId(e.target.value)} placeholder="All terms" options={terms.map((t) => ({ value: t.id, label: `Term ${t.number} ${t.year}` }))} />
        </div>
        {loading ? <Spinner /> : error ? <ErrorBox>{error}</ErrorBox> : (
          <Table head={['Exam', 'Class', 'Term', 'Type', 'Out of', 'Status', 'Created']} empty={!data?.length}>
            {data?.map((e) => (
              <tr key={e.id} className="hover:bg-navy-50/50">
                <Td><Link href={`/app/exams/${e.id}`} className="font-medium text-navy-900 hover:underline">{e.name}</Link></Td>
                <Td>{e.class.name}</Td><Td>T{e.term.number} {e.term.year}</Td><Td>{e.type}</Td><Td>{e.outOf}</Td>
                <Td>{e.published ? <Badge tone="green">Published</Badge> : <Badge tone="amber">Draft</Badge>}</Td>
                <Td>{fmtDate(e.createdAt)}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <NewExam open={open} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); reload(); }} />
    </>
  );
}

function NewExam({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { classes, terms } = useRefs();
  const toast = useToast();
  const [f, setF] = useState({ name: '', type: 'ENDTERM', outOf: '100', termId: '' });
  const [sel, setSel] = useState<string[]>([]);
  const [err, setErr] = useState('');
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!sel.length) return setErr('Pick at least one class');
    try {
      await api.post('/exams', { name: f.name, type: f.type, outOf: Number(f.outOf), termId: f.termId || undefined, classId: sel[0], classIds: sel });
      toast(`Exam created for ${sel.length} class(es)`); setSel([]); onSaved();
    } catch (e: any) { setErr(e.message); }
  }
  return (
    <Modal open={open} onClose={onClose} title="New exam">
      <form onSubmit={save} className="space-y-4">
        <Field label="Name"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. End Term 3 Exam" /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Type"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={['CAT', 'OPENER', 'MIDTERM', 'ENDTERM', 'MOCK'].map((v) => ({ value: v, label: v }))} /></Field>
          <Field label="Out of"><Input type="number" value={f.outOf} onChange={(e) => setF({ ...f, outOf: e.target.value })} /></Field>
          <Field label="Term"><Select value={f.termId} onChange={(e) => setF({ ...f, termId: e.target.value })} placeholder="Current" options={terms.map((t) => ({ value: t.id, label: `T${t.number} ${t.year}` }))} /></Field>
        </div>
        <Field label="Classes">
          <div className="flex flex-wrap gap-2">
            {classes.map((c) => (
              <label key={c.id} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-sm ${sel.includes(c.id) ? 'border-navy-900 bg-navy-900 text-white' : 'border-slate-200'}`}>
                <input type="checkbox" className="hidden" checked={sel.includes(c.id)} onChange={() => setSel(sel.includes(c.id) ? sel.filter((x) => x !== c.id) : [...sel, c.id])} />
                {c.name}
              </label>
            ))}
          </div>
        </Field>
        <ErrorBox>{err}</ErrorBox>
        <Button className="w-full">Create</Button>
      </form>
    </Modal>
  );
}
