'use client';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate } from '@/lib/api';
import { classOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, useToast } from '@/components/ui';

export default function Academics() {
  const [tab, setTab] = useState<'classes' | 'subjects' | 'terms' | 'grading' | 'promote'>('classes');
  return (
    <>
      <PageHeader title="Classes & Subjects" subtitle="School structure, terms, grading scales and end-of-year promotion." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'classes', label: 'Classes & streams' }, { value: 'subjects', label: 'Subjects & topics' }, { value: 'terms', label: 'Terms' },
        { value: 'grading', label: 'Grading' }, { value: 'promote', label: 'Promotion' },
      ]} />
      {tab === 'classes' && <Classes />}
      {tab === 'subjects' && <Subjects />}
      {tab === 'terms' && <Terms />}
      {tab === 'grading' && <Grading />}
      {tab === 'promote' && <Promote />}
    </>
  );
}

function Classes() {
  const { classes, reload } = useRefs();
  const staff = useApi<any[]>('/staff');
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', level: '', curriculum: 'CBC', streams: 'East, West' });
  const teachers = (staff.data ?? []).filter((s) => s.role === 'TEACHER' || s.role === 'PRINCIPAL').map((s) => ({ value: s.id, label: s.name }));
  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Add class</Button></div>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {classes.map((c) => (
          <Card key={c.id} title={<>{c.name} <Badge tone={c.curriculum === 'CBC' ? 'gold' : 'navy'}>{c.curriculum === 'CBC' ? 'CBC' : '8-4-4'}</Badge></>}
            actions={<Button size="sm" variant="ghost" onClick={async () => { if (confirm(`Delete ${c.name}? Students keep their records but lose the stream.`)) { await api.del(`/academics/classes/${c.id}`); reload(); } }}><Trash2 className="h-4 w-4" /></Button>}>
            <ul className="space-y-2">
              {c.streams.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className="w-20 font-medium">{s.name}</span>
                  <Select className="flex-1" value={s.classTeacherId ?? ''} placeholder="Class teacher…" options={teachers}
                    onChange={async (e) => { await api.patch(`/academics/streams/${s.id}`, { classTeacherId: e.target.value || null }); toast('Class teacher set'); reload(); }} />
                </li>
              ))}
            </ul>
            <AddStream classId={c.id} onDone={reload} />
          </Card>
        ))}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Add class">
        <div className="space-y-3">
          <Field label="Name"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Grade 11" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Level (number)"><Input type="number" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value })} /></Field>
            <Field label="Curriculum"><Select value={f.curriculum} onChange={(e) => setF({ ...f, curriculum: e.target.value })} options={[{ value: 'CBC', label: 'CBC / CBE' }, { value: 'EIGHT_FOUR_FOUR', label: '8-4-4' }]} /></Field>
          </div>
          <Field label="Streams" hint="Comma separated"><Input value={f.streams} onChange={(e) => setF({ ...f, streams: e.target.value })} /></Field>
          <Button className="w-full" onClick={async () => {
            try { await api.post('/academics/classes', { name: f.name, level: Number(f.level), curriculum: f.curriculum, streams: f.streams.split(',').map((s) => s.trim()).filter(Boolean) }); setOpen(false); reload(); }
            catch (e: any) { toast(e.message, 'err'); }
          }}>Create</Button>
        </div>
      </Modal>
    </>
  );
}

function AddStream({ classId, onDone }: { classId: string; onDone: () => void }) {
  const [name, setName] = useState('');
  return (
    <div className="mt-3 flex gap-2 border-t pt-3">
      <Input placeholder="New stream" value={name} onChange={(e) => setName(e.target.value)} />
      <Button size="sm" variant="outline" disabled={!name} onClick={async () => { await api.post('/academics/streams', { classId, name }); setName(''); onDone(); }}>Add</Button>
    </div>
  );
}

function Subjects() {
  const { subjects, reload } = useRefs();
  const toast = useToast();
  const [f, setF] = useState({ name: '', code: '', curriculum: 'EIGHT_FOUR_FOUR' });
  const [topic, setTopic] = useState<Record<string, string>>({});
  return (
    <>
      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Input placeholder="Subject name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input placeholder="Code (e.g. FRE)" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
          <Select value={f.curriculum} onChange={(e) => setF({ ...f, curriculum: e.target.value })} options={[{ value: 'EIGHT_FOUR_FOUR', label: '8-4-4' }, { value: 'CBC', label: 'CBC' }]} />
          <Button onClick={async () => { try { await api.post('/academics/subjects', f); setF({ ...f, name: '', code: '' }); reload(); } catch (e: any) { toast(e.message, 'err'); } }}>Add subject</Button>
        </div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {subjects.map((s) => (
          <Card key={s.id} title={<>{s.name} <span className="text-xs text-slate-400">{s.code}</span> <Badge tone={s.curriculum === 'CBC' ? 'gold' : 'navy'}>{s.curriculum === 'CBC' ? 'CBC' : '8-4-4'}</Badge></>}
            actions={<Button size="sm" variant="ghost" onClick={async () => { if (confirm(`Delete ${s.name} and all its marks?`)) { await api.del(`/academics/subjects/${s.id}`); reload(); } }}><Trash2 className="h-4 w-4" /></Button>}>
            <div className="mb-2 text-xs font-medium uppercase text-slate-500">Topics / strands</div>
            <div className="flex flex-wrap gap-1.5">
              {s.topics.map((t) => <span key={t.id} className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2 py-0.5 text-xs">{t.name}
                <button onClick={async () => { await api.del(`/academics/topics/${t.id}`); reload(); }} aria-label="Remove">×</button></span>)}
              {!s.topics.length && <span className="text-xs text-slate-400">None yet</span>}
            </div>
            <div className="mt-3 flex gap-2">
              <Input placeholder="Add topic" value={topic[s.id] ?? ''} onChange={(e) => setTopic({ ...topic, [s.id]: e.target.value })} />
              <Button size="sm" variant="outline" disabled={!topic[s.id]} onClick={async () => { await api.post('/academics/topics', { subjectId: s.id, name: topic[s.id] }); setTopic({ ...topic, [s.id]: '' }); reload(); }}>Add</Button>
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}

function Terms() {
  const { terms, reload } = useRefs();
  const toast = useToast();
  const [f, setF] = useState({ year: String(new Date().getFullYear()), number: '1', startDate: '', endDate: '', nextTermOpens: '' });
  return (
    <Card pad={false}>
      <div className="grid gap-3 border-b p-4 sm:grid-cols-6">
        <Input type="number" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} />
        <Select value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} options={['1', '2', '3'].map((n) => ({ value: n, label: `Term ${n}` }))} />
        <Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} title="Opens" />
        <Input type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} title="Closes" />
        <Input type="date" value={f.nextTermOpens} onChange={(e) => setF({ ...f, nextTermOpens: e.target.value })} title="Next term opens" />
        <Button onClick={async () => { try { await api.post('/academics/terms', { ...f, year: Number(f.year), number: Number(f.number), nextTermOpens: f.nextTermOpens || undefined, current: true }); reload(); toast('Term created and set as current'); } catch (e: any) { toast(e.message, 'err'); } }}>Add term</Button>
      </div>
      <Table head={['Term', 'Opens', 'Closes', 'Next term opens', '']}>
        {terms.map((t) => (
          <tr key={t.id}><Td className="font-medium">Term {t.number}, {t.year}</Td><Td>{fmtDate(t.startDate)}</Td><Td>{fmtDate(t.endDate)}</Td><Td>{fmtDate(t.nextTermOpens)}</Td>
            <Td>{t.current ? <Badge tone="green">Current</Badge> : <Button size="sm" variant="ghost" onClick={async () => { await api.patch(`/academics/terms/${t.id}`, { current: true }); reload(); }}>Make current</Button>}</Td></tr>
        ))}
      </Table>
    </Card>
  );
}

function Grading() {
  const scales = useApi<any[]>('/academics/grading');
  const toast = useToast();
  const [edit, setEdit] = useState<Record<string, any[]>>({});
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {scales.data?.map((g) => {
        const bands = edit[g.id] ?? g.bands;
        return (
          <Card key={g.id} title={g.name} actions={edit[g.id] && <Button size="sm" onClick={async () => { await api.put(`/academics/grading/${g.id}`, { bands: bands.map((b: any) => ({ ...b, min: Number(b.min), max: Number(b.max), points: Number(b.points) })) }); toast('Saved'); setEdit({ ...edit, [g.id]: undefined as any }); scales.reload(); }}>Save</Button>} pad={false}>
            <Table head={['Grade', 'Min %', 'Max %', 'Points', 'Remark']}>
              {bands.map((b: any, i: number) => (
                <tr key={i}>
                  {(['grade', 'min', 'max', 'points', 'remark'] as const).map((k) => (
                    <Td key={k}><Input className={k === 'remark' ? '' : 'w-20'} value={b[k]} onChange={(e) => { const nb = bands.map((x: any) => ({ ...x })); nb[i][k] = e.target.value; setEdit({ ...edit, [g.id]: nb }); }} /></Td>
                  ))}
                </tr>
              ))}
            </Table>
          </Card>
        );
      })}
    </div>
  );
}

function Promote() {
  const { classes, reload } = useRefs();
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  return (
    <Card title="End-of-year promotion">
      <p className="mb-4 text-sm text-slate-600">Promote the top class first (graduate it), then work downwards so classes don’t mix. Students move into the stream with the same name.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="From class"><Select value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Select…" options={classOptions(classes)} /></Field>
        <Field label="To class"><Select value={to} onChange={(e) => setTo(e.target.value)} placeholder="Select…" options={[{ value: 'GRADUATE', label: '🎓 Graduate / completed' }, ...classOptions(classes)]} /></Field>
        <div className="flex items-end"><Button disabled={!from || !to || from === to} onClick={async () => {
          if (!confirm('Promote these students now?')) return;
          try { const r = await api.post('/students/promote', { fromClassId: from, toClassId: to === 'GRADUATE' ? null : to }); toast(r.graduated ? 'Class graduated' : `${r.moved} students promoted`); reload(); }
          catch (e: any) { toast(e.message, 'err'); }
        }}>Promote</Button></div>
      </div>
    </Card>
  );
}
