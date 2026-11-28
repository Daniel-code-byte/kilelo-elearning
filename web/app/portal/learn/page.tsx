'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate } from '@/lib/api';
import { Badge, Button, Card, Empty, Spinner, Tabs, Textarea, useToast } from '@/components/ui';

export default function Learn() {
  const [tab, setTab] = useState<'lessons' | 'quizzes' | 'assignments'>('lessons');
  return (
    <>
      <h1 className="mb-3 text-xl font-bold text-navy-900">Learn</h1>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'lessons', label: 'Lessons' }, { value: 'quizzes', label: 'Quizzes' }, { value: 'assignments', label: 'Assignments' }]} />
      {tab === 'lessons' && <LessonList />}
      {tab === 'quizzes' && <QuizList />}
      {tab === 'assignments' && <AssignmentList />}
    </>
  );
}

function LessonList() {
  const { data, loading } = useApi<any[]>('/elearning/lessons');
  if (loading) return <Spinner />;
  if (!data?.length) return <Empty>No lessons for your class yet.</Empty>;
  const bySubject = data.reduce<Record<string, any[]>>((m, l) => ({ ...m, [l.subject.name]: [...(m[l.subject.name] ?? []), l] }), {});
  return (
    <div className="space-y-4">
      {Object.entries(bySubject).map(([subject, ls]) => (
        <Card key={subject} title={subject} pad={false}>
          <ul className="divide-y">
            {ls.map((l) => (
              <li key={l.id}><Link href={`/portal/lesson/${l.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-navy-50/50">
                <div><div className="font-medium text-navy-900">{l.title}</div><div className="text-xs text-slate-500">{l.topic?.name}</div></div>
                {l.completed && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
              </Link></li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

function QuizList() {
  const { data, loading } = useApi<any[]>('/elearning/quizzes');
  if (loading) return <Spinner />;
  if (!data?.length) return <Empty>No quizzes yet.</Empty>;
  return (
    <div className="space-y-3">
      {data.map((q) => (
        <Link key={q.id} href={`/portal/quiz/${q.id}`}>
          <Card className="mb-3 hover:border-gold-400">
            <div className="flex items-center justify-between">
              <div><div className="font-semibold text-navy-900">{q.title}</div><div className="text-xs text-slate-500">{q.subject.name} • {q.questionCount} questions{q.timeLimitMin ? ` • ${q.timeLimitMin} min` : ''}</div></div>
              {q.bestPercent !== null ? <Badge tone={q.bestPercent >= 70 ? 'green' : q.bestPercent >= 40 ? 'amber' : 'red'}>Best {q.bestPercent}%</Badge> : <Badge tone="gold">New</Badge>}
            </div>
          </Card>
        </Link>
      ))}
    </div>
  );
}

function AssignmentList() {
  const { data, loading, reload } = useApi<any[]>('/elearning/assignments');
  const toast = useToast();
  const [text, setText] = useState<Record<string, string>>({});
  if (loading) return <Spinner />;
  if (!data?.length) return <Empty>No assignments.</Empty>;
  return (
    <div className="space-y-3">
      {data.map((a) => (
        <Card key={a.id} title={a.title} actions={<span className="text-xs text-slate-500">Due {fmtDate(a.dueDate)}</span>}>
          <div className="text-xs text-slate-500">{a.subject}</div>
          <p className="mt-2 whitespace-pre-wrap text-sm">{a.instructions}</p>
          {a.mine?.score != null && <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm">Score: <b>{a.mine.score}/{a.maxScore}</b>{a.mine.feedback && <> — {a.mine.feedback}</>}</div>}
          <Textarea className="mt-3" rows={3} placeholder="Your answer" defaultValue={a.mine?.text ?? ''} onChange={(e) => setText({ ...text, [a.id]: e.target.value })} />
          <div className="mt-2 flex justify-end">
            <Button size="sm" disabled={!text[a.id]} onClick={async () => { try { await api.post(`/elearning/assignments/${a.id}/submit`, { text: text[a.id] }); toast('Submitted'); reload(); } catch (e: any) { toast(e.message, 'err'); } }}>{a.mine ? 'Update submission' : 'Submit'}</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
