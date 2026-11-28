'use client';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FileDown, Send, CheckCircle2, Sparkles } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, getSession, isManager } from '@/lib/api';
import { useRefs } from '@/components/RefData';
import { Badge, Button, Card, Empty, ErrorBox, Field, Input, Modal, PageHeader, Select, Spinner, Stat, Table, Tabs, Td, gradeTone, useToast } from '@/components/ui';

type Tab = 'marks' | 'progress' | 'analysis' | 'reports';

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  const exam = useApi<any>(`/exams`).data?.find((e: any) => e.id === id);
  const [tab, setTab] = useState<Tab>('marks');
  const manager = isManager(getSession()?.user.role);
  const toast = useToast();
  const [pub, setPub] = useState(false);

  if (!exam) return <Spinner />;
  return (
    <>
      <PageHeader title={exam.name} subtitle={`${exam.class.name} • Term ${exam.term.number} ${exam.term.year} • out of ${exam.outOf}`}
        actions={manager && (exam.published
          ? <><Badge tone="green">Published</Badge><Button variant="outline" size="sm" onClick={async () => { await api.patch(`/exams/${id}`, { published: false }); location.reload(); }}>Unpublish</Button></>
          : <Button variant="gold" onClick={() => setPub(true)}><CheckCircle2 className="h-4 w-4" />Publish results</Button>)} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'marks', label: 'Enter marks' }, { value: 'progress', label: 'Entry progress' },
        { value: 'analysis', label: 'Analysis' }, { value: 'reports', label: 'Reports & SMS' },
      ]} />
      {tab === 'marks' && <MarkEntry exam={exam} />}
      {tab === 'progress' && <Progress id={id} />}
      {tab === 'analysis' && <Analysis id={id} classId={exam.classId} />}
      {tab === 'reports' && <Reports exam={exam} />}
      <Modal open={pub} onClose={() => setPub(false)} title="Publish results">
        <p className="text-sm text-slate-600">Parents and students will see these results in the app. Teachers can no longer edit marks.</p>
        <div className="mt-4 flex flex-col gap-2">
          <Button onClick={async () => { await api.post(`/exams/${id}/publish`, { notifyParents: false }); toast('Published'); location.reload(); }}>Publish only</Button>
          <Button variant="gold" onClick={async () => { const r = await api.post(`/exams/${id}/publish`, { notifyParents: true }); toast(`Published — ${r.notified?.sent ?? 0} SMS sent`); location.reload(); }}>Publish & SMS results to parents</Button>
        </div>
      </Modal>
    </>
  );
}

function MarkEntry({ exam }: { exam: any }) {
  const { classes, subjects } = useRefs();
  const toast = useToast();
  const role = getSession()?.user.role;
  const assignments = useApi<any[]>(role === 'TEACHER' ? `/staff/assignments?teacherId=${getSession()?.user.id}` : null);
  const klass = classes.find((c) => c.id === exam.classId);
  const streamOpts = (klass?.streams ?? []).filter((s) => role !== 'TEACHER' || assignments.data?.some((a) => a.streamId === s.id)).map((s) => ({ value: s.id, label: s.name }));
  const [streamId, setStream] = useState('');
  const subjOpts = subjects.filter((s) => s.curriculum === klass?.curriculum)
    .filter((s) => role !== 'TEACHER' || assignments.data?.some((a) => a.subjectId === s.id && (!streamId || a.streamId === streamId)))
    .map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` }));
  const [subjectId, setSubject] = useState('');
  const sheet = useApi<any>(streamId && subjectId ? `/exams/${exam.id}/marksheet?streamId=${streamId}&subjectId=${subjectId}` : null);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (sheet.data) setVals(Object.fromEntries(sheet.data.rows.map((r: any) => [r.studentId, r.absent ? 'X' : r.score ?? ''])));
  }, [sheet.data]);

  async function save() {
    const entries = Object.entries(vals).filter(([, v]) => String(v).trim() !== '').map(([studentId, v]) => {
      const s = String(v).trim().toUpperCase();
      return s === 'X' || s === 'ABS' ? { studentId, score: null, absent: true } : { studentId, score: Number(s), absent: false };
    });
    const bad = entries.find((e) => e.score !== null && (isNaN(e.score) || e.score < 0 || e.score > exam.outOf));
    if (bad) return toast(`Scores must be 0–${exam.outOf} or X for absent`, 'err');
    if (!entries.length) return toast('Nothing to save', 'err');
    setBusy(true);
    try { const r = await api.post(`/exams/${exam.id}/marks`, { subjectId, entries }); toast(`Saved ${r.saved} marks`); sheet.reload(); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }

  const keyNav = (e: React.KeyboardEvent<HTMLInputElement>, i: number) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); (document.getElementById(`m-${i + 1}`) as HTMLInputElement)?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (document.getElementById(`m-${i - 1}`) as HTMLInputElement)?.focus(); }
  };

  return (
    <Card>
      <div className="mb-4 flex flex-wrap gap-3">
        <Select className="w-44" value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="Stream" options={streamOpts} />
        <Select className="w-72" value={subjectId} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" options={subjOpts} />
        {sheet.data && <Button onClick={save} loading={busy} className="ml-auto">Save marks</Button>}
      </div>
      {!streamId || !subjectId ? <Empty>Pick a stream and subject to start. Type a score and press Enter to move down. Use X for absent.</Empty>
        : sheet.loading ? <Spinner /> : sheet.error ? <ErrorBox>{sheet.error}</ErrorBox> : (
          <Table head={['#', 'Adm', 'Name', `Score / ${exam.outOf}`, '']}>
            {sheet.data.rows.map((r: any, i: number) => (
              <tr key={r.studentId}>
                <Td className="text-slate-400">{i + 1}</Td><Td className="font-mono text-xs">{r.admNo}</Td><Td>{r.name}</Td>
                <Td><Input id={`m-${i}`} className="w-24" value={vals[r.studentId] ?? ''} onKeyDown={(e) => keyNav(e, i)} onChange={(e) => setVals({ ...vals, [r.studentId]: e.target.value })} /></Td>
                <Td>{r.entered && <Badge tone="green">saved</Badge>}</Td>
              </tr>
            ))}
          </Table>
        )}
    </Card>
  );
}

function Progress({ id }: { id: string }) {
  const { data, loading } = useApi<any[]>(`/exams/${id}/progress`);
  if (loading || !data) return <Spinner />;
  const codes = data[0]?.subjects.map((s: any) => s.code) ?? [];
  return (
    <Card pad={false}>
      <Table head={['Stream', 'Students', ...codes]}>
        {data.map((st) => (
          <tr key={st.streamId}>
            <Td className="font-medium">{st.stream}</Td><Td>{st.students}</Td>
            {st.subjects.map((s: any) => {
              const done = st.students && s.entered >= st.students;
              return <Td key={s.subjectId} title={s.teacher ?? 'Unassigned'}><Badge tone={done ? 'green' : s.entered ? 'amber' : 'slate'}>{s.entered}/{st.students}</Badge></Td>;
            })}
          </tr>
        ))}
      </Table>
      <p className="p-4 text-xs text-slate-500">Hover a cell to see the subject teacher.</p>
    </Card>
  );
}

function Analysis({ id, classId }: { id: string; classId: string }) {
  const { classes } = useRefs();
  const [streamId, setStream] = useState('');
  const { data: a, loading, error } = useApi<any>(`/analytics/exam/${id}${streamId ? `?streamId=${streamId}` : ''}`);
  const klass = classes.find((c) => c.id === classId);
  const dist = useMemo(() => (a ? a.grades.map((g: string) => ({ grade: g, students: a.summary.distribution[g] })) : []), [a]);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!a.students.length) return <Card><Empty>No marks entered yet.</Empty></Card>;
  return (
    <div className="space-y-6">
      <Select className="w-48" value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="Whole class" options={(klass?.streams ?? []).map((s) => ({ value: s.id, label: s.name }))} />
      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Mean grade" value={a.summary.meanGrade} hint={`${a.summary.meanPoints.toFixed(3)} points`} accent />
        <Stat label="Mean score" value={`${a.summary.meanScore.toFixed(1)}%`} hint={`${a.summary.students} students`} />
        <Stat label="Value added" value={a.summary.deviation === null ? '—' : `${a.summary.deviation >= 0 ? '+' : ''}${a.summary.deviation.toFixed(3)}`} hint={a.previousExam ? `vs ${a.previousExam.name}` : 'No earlier exam'} />
        <Stat label="Boys / Girls" value={a.summary.genders.map((g: any) => g.meanPoints.toFixed(2)).join(' / ')} hint="mean points" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Grade distribution">
          <div className="h-56"><ResponsiveContainer><BarChart data={dist}><CartesianGrid stroke="#EEF2F8" vertical={false} /><XAxis dataKey="grade" fontSize={11} /><YAxis allowDecimals={false} fontSize={11} /><Tooltip /><Bar dataKey="students" fill="#0B1F3A" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
        </Card>
        <Card title="Streams" pad={false}>
          <Table head={['Stream', 'Students', 'Mean pts', 'Grade', 'Dev']}>
            {a.streams.map((s: any) => (
              <tr key={s.stream}><Td className="font-medium">{s.stream}</Td><Td>{s.students}</Td><Td>{s.meanPoints.toFixed(3)}</Td><Td><Badge tone={gradeTone(s.meanGrade)}>{s.meanGrade}</Badge></Td>
                <Td className={s.deviation >= 0 ? 'text-emerald-600' : 'text-red-600'}>{s.deviation === null ? '—' : s.deviation.toFixed(3)}</Td></tr>
            ))}
          </Table>
        </Card>
      </div>
      <Card title="Subject analysis" pad={false}>
        <Table head={['Subject', 'Entries', 'Mean %', 'Mean pts', 'Grade', 'By stream', 'Top student']}>
          {a.subjects.map((s: any) => (
            <tr key={s.id}><Td className="font-medium">{s.name}</Td><Td>{s.entries}</Td><Td>{s.meanScore.toFixed(1)}</Td><Td>{s.meanPoints.toFixed(3)}</Td>
              <Td><Badge tone={gradeTone(s.meanGrade)}>{s.meanGrade}</Badge></Td>
              <Td className="text-xs">{s.byStream.map((b: any) => `${b.stream}: ${b.grade}`).join(', ')}</Td>
              <Td className="text-xs">{s.top[0] ? `${s.top[0].name} (${s.top[0].score})` : ''}</Td></tr>
          ))}
        </Table>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Most improved" pad={false}>
          <Table head={['Student', 'Stream', 'Grade', 'Dev']} empty={!a.mostImproved.length}>
            {a.mostImproved.map((s: any) => <tr key={s.admNo}><Td>{s.name}</Td><Td>{s.stream}</Td><Td>{s.meanGrade}</Td><Td className="text-emerald-600">+{s.deviation.toFixed(2)}</Td></tr>)}
          </Table>
        </Card>
        <Card title="Biggest drops" pad={false}>
          <Table head={['Student', 'Stream', 'Grade', 'Dev']} empty={!a.mostDropped.length}>
            {a.mostDropped.map((s: any) => <tr key={s.admNo}><Td>{s.name}</Td><Td>{s.stream}</Td><Td>{s.meanGrade}</Td><Td className="text-red-600">{s.deviation.toFixed(2)}</Td></tr>)}
          </Table>
        </Card>
      </div>
      <Card title="Merit list" pad={false}>
        <Table head={['Pos', 'Adm', 'Name', 'Str', ...a.subjects.map((s: any) => s.code).sort(), 'Total', 'Pts', 'Grade', 'Dev']}>
          {a.students.map((s: any) => (
            <tr key={s.studentId}>
              <Td>{s.classPosition}</Td><Td className="font-mono text-xs">{s.admNo}</Td><Td className="whitespace-nowrap">{s.name}</Td><Td>{s.stream}</Td>
              {a.subjects.map((x: any) => x.code).sort().map((c: string) => { const r = s.subjects.find((y: any) => y.code === c); return <Td key={c} className="text-xs">{r ? (r.absent ? 'X' : `${r.score}${r.grade}`) : '-'}</Td>; })}
              <Td>{s.total}</Td><Td>{s.meanPoints.toFixed(2)}</Td><Td><Badge tone={gradeTone(s.meanGrade)}>{s.meanGrade}</Badge></Td><Td>{s.deviation?.toFixed(2) ?? ''}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}

function Reports({ exam }: { exam: any }) {
  const { classes } = useRefs();
  const toast = useToast();
  const klass = classes.find((c) => c.id === exam.classId);
  const [streamId, setStream] = useState('');
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState('');
  const [preview, setPreview] = useState<any[] | null>(null);
  const run = async (key: string, fn: () => Promise<any>) => { setBusy(key); try { await fn(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); } };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Print">
        <div className="space-y-4">
          <Field label="Stream"><Select value={streamId} onChange={(e) => setStream(e.target.value)} placeholder="Whole class" options={(klass?.streams ?? []).map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} /> Use AI (Claude) for richer comments — slower, needs API key</label>
          <div className="flex flex-wrap gap-2">
            <Button loading={busy === 'rf'} onClick={() => run('rf', () => api.open(`/reports/exam/${exam.id}/bulk?streamId=${streamId}${ai ? '&ai=1' : ''}`))}><FileDown className="h-4 w-4" />Report forms (PDF)</Button>
            <Button variant="outline" loading={busy === 'ml'} onClick={() => run('ml', () => api.open(`/reports/exam/${exam.id}/merit-list?streamId=${streamId}`))}><FileDown className="h-4 w-4" />Merit list</Button>
            <Button variant="ghost" loading={busy === 'cm'} onClick={() => run('cm', async () => setPreview(await api.post(`/ai/comments/${exam.id}`, { streamId: streamId || undefined, useLlm: ai })))}><Sparkles className="h-4 w-4" />Preview comments</Button>
          </div>
        </div>
      </Card>
      <Card title="SMS results to parents">
        <p className="text-sm text-slate-600">Each parent gets their child’s subject scores, mean grade, positions and deviation.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="gold" loading={busy === 'sms'} onClick={() => run('sms', async () => { const r = await api.post(`/exams/${exam.id}/send-results`, { streamId: streamId || undefined }); toast(`${r.sent} messages sent for ${r.students} students`); })}><Send className="h-4 w-4" />Send SMS</Button>
          <Button variant="outline" loading={busy === 'wa'} onClick={() => run('wa', async () => { const r = await api.post(`/exams/${exam.id}/send-results`, { streamId: streamId || undefined, channel: 'WHATSAPP' }); toast(`${r.sent} WhatsApp messages sent`); })}>WhatsApp</Button>
        </div>
      </Card>
      {preview && (
        <Card title="Generated comments" className="lg:col-span-2" pad={false}>
          <Table head={['Student', 'Grade', 'Class teacher', 'Principal']}>
            {preview.map((c) => <tr key={c.studentId}><Td className="whitespace-nowrap">{c.name}</Td><Td>{c.meanGrade}</Td><Td className="text-xs">{c.classTeacher}</Td><Td className="text-xs">{c.principal}</Td></tr>)}
          </Table>
        </Card>
      )}
    </div>
  );
}

