'use client';
import { useState } from 'react';
import { Plus, Sparkles, Trash2, Eye, BarChart2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate } from '@/lib/api';
import { streamOptions, useRefs } from '@/components/RefData';
import { Markdown, Video } from '@/components/Markdown';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Table, Tabs, Td, Textarea, useToast } from '@/components/ui';

type Tab = 'lessons' | 'quizzes' | 'assignments';

export default function Elearning() {
  const [tab, setTab] = useState<Tab>('lessons');
  return (
    <>
      <PageHeader title="E-Learning" subtitle="Lessons, auto-marked quizzes and assignments. Weak topics in exams and quizzes point students to the right content." />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'lessons', label: 'Lessons' }, { value: 'quizzes', label: 'Quizzes' }, { value: 'assignments', label: 'Assignments' }]} />
      {tab === 'lessons' && <Lessons />}
      {tab === 'quizzes' && <Quizzes />}
      {tab === 'assignments' && <Assignments />}
    </>
  );
}

function levelOptions(classes: ReturnType<typeof useRefs>['classes']) {
  return classes.map((c) => ({ value: String(c.level), label: c.name }));
}

function Lessons() {
  const { classes, subjects } = useRefs();
  const toast = useToast();
  const [subjectId, setSubject] = useState('');
  const list = useApi<any[]>(`/elearning/lessons?subjectId=${subjectId}`);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<any>(null);
  const blank = { subjectId: '', topicId: '', classLevel: '', title: '', content: '', videoUrl: '', attachmentUrl: '' };
  const [f, setF] = useState(blank);
  const subj = subjects.find((s) => s.id === f.subjectId);
  async function save() {
    try {
      await api.post('/elearning/lessons', { ...f, classLevel: Number(f.classLevel), topicId: f.topicId || null, videoUrl: f.videoUrl || null, attachmentUrl: f.attachmentUrl || null });
      toast('Lesson published'); setOpen(false); setF(blank); list.reload();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  async function upload(file: File) {
    try { const r = await api.upload('/uploads', file); setF((x) => ({ ...x, attachmentUrl: r.url })); toast('File uploaded'); } catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <Card pad={false} title="Lessons" actions={<>
      <Select className="w-52" value={subjectId} onChange={(e) => setSubject(e.target.value)} placeholder="All subjects" options={subjects.map((s) => ({ value: s.id, label: s.name }))} />
      <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New lesson</Button></>}>
      {list.loading ? <Spinner /> : (
        <Table head={['Title', 'Subject', 'Topic', 'Class', 'Media', 'Added', '']} empty={!list.data?.length}>
          {list.data?.map((l) => (
            <tr key={l.id}>
              <Td className="font-medium">{l.title}</Td><Td>{l.subject.name}</Td><Td>{l.topic?.name ?? '—'}</Td><Td>{classes.find((c) => c.level === l.classLevel)?.name ?? l.classLevel}</Td>
              <Td>{l.videoUrl && <Badge tone="navy">video</Badge>} {l.attachmentUrl && <Badge>file</Badge>}</Td><Td>{fmtDate(l.createdAt)}</Td>
              <Td className="whitespace-nowrap">
                <Button size="sm" variant="ghost" onClick={async () => setView(await api.get(`/elearning/lessons/${l.id}`))}><Eye className="h-4 w-4" /></Button>
                <Button size="sm" variant="ghost" onClick={async () => { if (confirm('Delete lesson?')) { await api.del(`/elearning/lessons/${l.id}`); list.reload(); } }}><Trash2 className="h-4 w-4" /></Button>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New lesson" wide>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Subject"><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value, topicId: '' })} placeholder="Select…" options={subjects.map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <Field label="Topic"><Select value={f.topicId} onChange={(e) => setF({ ...f, topicId: e.target.value })} placeholder="—" options={(subj?.topics ?? []).map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Class"><Select value={f.classLevel} onChange={(e) => setF({ ...f, classLevel: e.target.value })} placeholder="Select…" options={levelOptions(classes)} /></Field>
          <div className="sm:col-span-3"><Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field></div>
          <div className="sm:col-span-3"><Field label="Notes" hint="Markdown: # heading, - bullet, **bold**, > tip"><Textarea rows={10} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field label="Video link (YouTube or MP4)" hint="Optional — keep lessons readable on low data"><Input value={f.videoUrl} onChange={(e) => setF({ ...f, videoUrl: e.target.value })} /></Field></div>
          <Field label="Attachment"><input type="file" className="text-sm" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />{f.attachmentUrl && <span className="text-xs text-emerald-600">Uploaded ✓</span>}</Field>
        </div>
        <div className="mt-4 flex justify-end"><Button onClick={save} disabled={!f.subjectId || !f.classLevel || !f.title || !f.content}>Publish lesson</Button></div>
      </Modal>
      <Modal open={!!view} onClose={() => setView(null)} title={view?.title ?? ''} wide>
        {view && <div className="space-y-4"><Video url={view.videoUrl} /><Markdown text={view.content} />{view.attachmentUrl && <a className="text-sm underline" href={view.attachmentUrl} target="_blank">Download attachment</a>}</div>}
      </Modal>
    </Card>
  );
}

type Q = { text: string; options: string[]; answerIndex: number; explanation: string };

function Quizzes() {
  const { classes, subjects } = useRefs();
  const toast = useToast();
  const list = useApi<any[]>('/elearning/quizzes');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<any>(null);
  const [f, setF] = useState({ subjectId: '', topicId: '', classLevel: '', title: '', timeLimitMin: '' });
  const [qs, setQs] = useState<Q[]>([{ text: '', options: ['', '', '', ''], answerIndex: 0, explanation: '' }]);
  const [gen, setGen] = useState(false);
  const subj = subjects.find((s) => s.id === f.subjectId);

  async function generate() {
    setGen(true);
    try {
      const topic = subj?.topics.find((t) => t.id === f.topicId)?.name ?? f.title;
      const r = await api.post<any[]>('/ai/generate-quiz', { subject: subj?.name ?? '', topic, classLevel: classes.find((c) => String(c.level) === f.classLevel)?.name ?? f.classLevel, count: 5 });
      setQs(r.map((q) => ({ text: q.text, options: q.options, answerIndex: q.answerIndex, explanation: q.explanation ?? '' })));
      toast(`${r.length} questions generated — review before publishing`);
    } catch (e: any) { toast(e.message, 'err'); } finally { setGen(false); }
  }
  async function save() {
    try {
      await api.post('/elearning/quizzes', {
        subjectId: f.subjectId, topicId: f.topicId || undefined, classLevel: Number(f.classLevel), title: f.title, timeLimitMin: f.timeLimitMin ? Number(f.timeLimitMin) : undefined,
        questions: qs.filter((q) => q.text).map((q) => ({ ...q, options: q.options.filter(Boolean), explanation: q.explanation || undefined })),
      });
      toast('Quiz published'); setOpen(false); list.reload();
      setQs([{ text: '', options: ['', '', '', ''], answerIndex: 0, explanation: '' }]);
    } catch (e: any) { toast(e.message, 'err'); }
  }
  const upd = (i: number, q: Partial<Q>) => setQs(qs.map((x, j) => (j === i ? { ...x, ...q } : x)));

  return (
    <Card pad={false} title="Quizzes" actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New quiz</Button>}>
      {list.loading ? <Spinner /> : (
        <Table head={['Title', 'Subject', 'Class', 'Questions', 'Created', '']} empty={!list.data?.length}>
          {list.data?.map((q) => (
            <tr key={q.id}><Td className="font-medium">{q.title}</Td><Td>{q.subject.name}</Td><Td>{classes.find((c) => c.level === q.classLevel)?.name ?? q.classLevel}</Td><Td>{q.questionCount}</Td><Td>{fmtDate(q.createdAt)}</Td>
              <Td className="whitespace-nowrap">
                <Button size="sm" variant="ghost" onClick={async () => setResults(await api.get(`/elearning/quizzes/${q.id}/results`))}><BarChart2 className="h-4 w-4" />Results</Button>
                <Button size="sm" variant="ghost" onClick={async () => { if (confirm('Delete quiz?')) { await api.del(`/elearning/quizzes/${q.id}`); list.reload(); } }}><Trash2 className="h-4 w-4" /></Button>
              </Td></tr>
          ))}
        </Table>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New quiz" wide>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Subject"><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value, topicId: '' })} placeholder="Select…" options={subjects.map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <Field label="Topic"><Select value={f.topicId} onChange={(e) => setF({ ...f, topicId: e.target.value })} placeholder="—" options={(subj?.topics ?? []).map((t) => ({ value: t.id, label: t.name }))} /></Field>
          <Field label="Class"><Select value={f.classLevel} onChange={(e) => setF({ ...f, classLevel: e.target.value })} placeholder="Select…" options={levelOptions(classes)} /></Field>
          <Field label="Time limit (min)"><Input type="number" value={f.timeLimitMin} onChange={(e) => setF({ ...f, timeLimitMin: e.target.value })} /></Field>
          <div className="sm:col-span-3"><Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field></div>
          <div className="flex items-end"><Button variant="gold" className="w-full" loading={gen} disabled={!f.subjectId || !f.classLevel} onClick={generate}><Sparkles className="h-4 w-4" />Generate with AI</Button></div>
        </div>
        <div className="mt-4 max-h-[50vh] space-y-4 overflow-y-auto pr-1">
          {qs.map((q, i) => (
            <div key={i} className="rounded-lg border p-3">
              <div className="flex gap-2"><span className="pt-2 text-sm font-semibold">{i + 1}.</span><Input value={q.text} placeholder="Question" onChange={(e) => upd(i, { text: e.target.value })} />
                <Button variant="ghost" onClick={() => setQs(qs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {q.options.map((o, k) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="radio" name={`a${i}`} checked={q.answerIndex === k} onChange={() => upd(i, { answerIndex: k })} title="Correct answer" />
                    <Input value={o} placeholder={`Option ${'ABCD'[k]}`} onChange={(e) => upd(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} />
                  </label>
                ))}
              </div>
              <Input className="mt-2" value={q.explanation} placeholder="Explanation shown after answering (optional)" onChange={(e) => upd(i, { explanation: e.target.value })} />
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between">
          <Button variant="outline" onClick={() => setQs([...qs, { text: '', options: ['', '', '', ''], answerIndex: 0, explanation: '' }])}><Plus className="h-4 w-4" />Add question</Button>
          <Button onClick={save} disabled={!f.subjectId || !f.classLevel || !f.title || !qs.some((q) => q.text)}>Publish quiz</Button>
        </div>
      </Modal>
      <Modal open={!!results} onClose={() => setResults(null)} title={`Results — ${results?.quiz.title ?? ''}`} wide>
        {results && (
          <div className="space-y-4">
            <div className="text-sm">Average: <b>{results.average ?? '—'}%</b> from {results.attempts.length} attempts</div>
            <Table head={['Question', 'Correct rate']}>{results.perQuestion.map((p: any) => <tr key={p.questionId}><Td>{p.text}</Td><Td><Badge tone={(p.correctRate ?? 0) >= 60 ? 'green' : 'red'}>{p.correctRate ?? '—'}%</Badge></Td></tr>)}</Table>
            <Table head={['Student', 'Score', 'When']} empty={!results.attempts.length}>{results.attempts.map((a: any) => <tr key={a.id}><Td>{a.name} <span className="text-xs text-slate-400">{a.admNo}</span></Td><Td>{a.score}/{a.total}</Td><Td>{new Date(a.createdAt).toLocaleString()}</Td></tr>)}</Table>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Assignments() {
  const { classes, subjects } = useRefs();
  const toast = useToast();
  const [streamId, setStream] = useState('');
  const list = useApi<any[]>(`/elearning/assignments?streamId=${streamId}`);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ subjectId: '', streamId: '', title: '', instructions: '', dueDate: '', maxScore: '100' });
  const [subs, setSubs] = useState<any>(null);
  const [grade, setGrade] = useState<Record<string, { score: string; feedback: string }>>({});
  return (
    <Card pad={false} title="Assignments" actions={<>
      <Select className="w-52" value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="All streams" options={streamOptions(classes)} />
      <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />New assignment</Button></>}>
      {list.loading ? <Spinner /> : (
        <Table head={['Title', 'Subject', 'Stream', 'Due', 'Submissions', '']} empty={!list.data?.length}>
          {list.data?.map((a) => (
            <tr key={a.id}><Td className="font-medium">{a.title}</Td><Td>{a.subject}</Td><Td>{a.stream}</Td><Td>{fmtDate(a.dueDate)}</Td><Td>{a.submissions}</Td>
              <Td><Button size="sm" variant="ghost" onClick={async () => setSubs(await api.get(`/elearning/assignments/${a.id}/submissions`))}>Mark</Button></Td></tr>
          ))}
        </Table>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title="New assignment">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Stream"><Select value={f.streamId} onChange={(e) => setF({ ...f, streamId: e.target.value })} placeholder="Select…" options={streamOptions(classes)} /></Field>
            <Field label="Subject"><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} placeholder="Select…" options={subjects.map((s) => ({ value: s.id, label: s.name }))} /></Field>
          </div>
          <Field label="Title"><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field label="Instructions"><Textarea rows={4} value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due"><Input type="datetime-local" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} /></Field>
            <Field label="Max score"><Input type="number" value={f.maxScore} onChange={(e) => setF({ ...f, maxScore: e.target.value })} /></Field>
          </div>
          <Button className="w-full" onClick={async () => { try { await api.post('/elearning/assignments', { ...f, maxScore: Number(f.maxScore), dueDate: new Date(f.dueDate).toISOString() }); setOpen(false); list.reload(); toast('Assignment created'); } catch (e: any) { toast(e.message, 'err'); } }}>Create</Button>
        </div>
      </Modal>
      <Modal open={!!subs} onClose={() => setSubs(null)} title={subs?.assignment.title ?? ''} wide>
        {!subs ? null : !subs.rows.length ? <Empty>No students in this stream.</Empty> : (
          <Table head={['Student', 'Submission', 'Score', 'Feedback', '']}>
            {subs.rows.map((r: any) => (
              <tr key={r.studentId}>
                <Td className="whitespace-nowrap">{r.name}</Td>
                <Td className="max-w-xs text-xs">{r.submission ? <>{r.submission.text}{r.submission.fileUrl && <a href={r.submission.fileUrl} target="_blank" className="ml-1 underline">file</a>}</> : <span className="text-slate-400">Not submitted</span>}</Td>
                <Td>{r.submission && <Input className="w-20" defaultValue={r.submission.score ?? ''} onChange={(e) => setGrade({ ...grade, [r.submission.id]: { score: e.target.value, feedback: grade[r.submission.id]?.feedback ?? r.submission.feedback ?? '' } })} />}</Td>
                <Td>{r.submission && <Input defaultValue={r.submission.feedback ?? ''} onChange={(e) => setGrade({ ...grade, [r.submission.id]: { score: grade[r.submission.id]?.score ?? String(r.submission.score ?? ''), feedback: e.target.value } })} />}</Td>
                <Td>{r.submission && <Button size="sm" disabled={!grade[r.submission.id]?.score} onClick={async () => { const g = grade[r.submission.id]; await api.post(`/elearning/submissions/${r.submission.id}/grade`, { score: Number(g.score), feedback: g.feedback || undefined }); toast('Saved'); }}>Save</Button>}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Modal>
    </Card>
  );
}

