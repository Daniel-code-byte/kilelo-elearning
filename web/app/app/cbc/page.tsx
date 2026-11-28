'use client';
import { useEffect, useState } from 'react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { useRefs } from '@/components/RefData';
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Select, Spinner, Table, Td, gradeTone, useToast } from '@/components/ui';

const LEVELS = ['EE1', 'EE2', 'ME1', 'ME2', 'AE1', 'AE2', 'BE1', 'BE2'];

export default function Cbc() {
  const { classes, subjects } = useRefs();
  const toast = useToast();
  const cbcClasses = classes.filter((c) => c.curriculum === 'CBC');
  const [streamId, setStream] = useState('');
  const [subjectId, setSubject] = useState('');
  const [topicId, setTopic] = useState('');
  const students = useApi<{ items: any[] }>(streamId ? `/students?streamId=${streamId}&size=500` : null);
  const history = useApi<any[]>(streamId && subjectId ? `/cbc/assessments?streamId=${streamId}&subjectId=${subjectId}&termId=` : null);
  const [vals, setVals] = useState<Record<string, { level: string; comment: string }>>({});
  const subject = subjects.find((s) => s.id === subjectId);
  useEffect(() => setVals({}), [streamId, subjectId, topicId]);

  async function save() {
    const entries = Object.entries(vals).filter(([, v]) => v.level).map(([studentId, v]) => ({ studentId, level: v.level, comment: v.comment || undefined }));
    if (!entries.length) return toast('Pick at least one level', 'err');
    try { const r = await api.post('/cbc/assessments', { subjectId, topicId: topicId || undefined, entries }); toast(`Saved ${r.saved} assessments`); setVals({}); history.reload(); }
    catch (e: any) { toast(e.message, 'err'); }
  }

  return (
    <>
      <PageHeader title="CBC Competency Assessment" subtitle="Record strand/sub-strand performance levels (EE, ME, AE, BE) for CBC classes." />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Field label="Stream"><Select value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="Select…" options={cbcClasses.flatMap((c) => c.streams.map((s) => ({ value: s.id, label: `${c.name} ${s.name}` })))} /></Field>
          <Field label="Learning area"><Select value={subjectId} onChange={(e) => setSubject(e.target.value)} placeholder="Select…" options={subjects.filter((s) => s.curriculum === 'CBC').map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <Field label="Strand (topic)"><Select value={topicId} onChange={(e) => setTopic(e.target.value)} placeholder="Whole learning area" options={(subject?.topics ?? []).map((t) => ({ value: t.id, label: t.name }))} /></Field>
        </div>
        {!streamId || !subjectId ? <Empty>Choose a stream and learning area.</Empty> : students.loading ? <Spinner /> : (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">Set all to:
              {LEVELS.map((l) => <button key={l} onClick={() => setVals(Object.fromEntries((students.data?.items ?? []).map((s) => [s.id, { level: l, comment: vals[s.id]?.comment ?? '' }])))} className="rounded border px-2 py-0.5 hover:bg-navy-50">{l}</button>)}
            </div>
            <Table head={['Adm', 'Learner', 'Level', 'Comment']}>
              {students.data?.items.map((s) => (
                <tr key={s.id}>
                  <Td className="font-mono text-xs">{s.admNo}</Td><Td>{s.firstName} {s.lastName}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1">
                      {LEVELS.map((l) => (
                        <button key={l} onClick={() => setVals({ ...vals, [s.id]: { level: l, comment: vals[s.id]?.comment ?? '' } })}
                          className={`rounded px-2 py-0.5 text-xs font-medium ${vals[s.id]?.level === l ? 'bg-navy-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{l}</button>
                      ))}
                    </div>
                  </Td>
                  <Td><Input className="min-w-[180px]" value={vals[s.id]?.comment ?? ''} onChange={(e) => setVals({ ...vals, [s.id]: { level: vals[s.id]?.level ?? '', comment: e.target.value } })} /></Td>
                </tr>
              ))}
            </Table>
            <div className="mt-4 flex justify-end"><Button onClick={save}>Save assessments</Button></div>
          </>
        )}
      </Card>
      {history.data && history.data.length > 0 && (
        <Card title="Recorded this term" className="mt-6" pad={false}>
          <Table head={['Date', 'Adm', 'Strand', 'Level', 'Comment']}>
            {history.data.slice(0, 100).map((h) => <tr key={h.id}><Td>{new Date(h.createdAt).toLocaleDateString()}</Td><Td>{h.admNo}</Td><Td>{h.topic ?? '—'}</Td><Td><Badge tone={gradeTone(h.level)}>{h.level}</Badge></Td><Td className="text-xs">{h.comment}</Td></tr>)}
          </Table>
        </Card>
      )}
    </>
  );
}
