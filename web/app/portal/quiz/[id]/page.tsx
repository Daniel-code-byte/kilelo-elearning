'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CheckCircle2, XCircle, Timer } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { Button, Card, ErrorBox, Spinner, cx, useToast } from '@/components/ui';

export default function QuizView() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data: q, loading, error } = useApi<any>(`/elearning/quizzes/${id}`);
  const [answers, setAnswers] = useState<number[]>([]);
  const [result, setResult] = useState<any>(null);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => { if (q?.timeLimitMin) setLeft(q.timeLimitMin * 60); }, [q]);
  useEffect(() => {
    if (left === null || result) return;
    if (left <= 0) { submit(); return; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left, result]);

  async function submit() {
    try { setResult(await api.post(`/elearning/quizzes/${id}/attempt`, { answers: q.questions.map((_: any, i: number) => answers[i] ?? -1) })); window.scrollTo(0, 0); }
    catch (e: any) { toast(e.message, 'err'); }
  }

  if (loading) return <Spinner />;
  if (error) return <ErrorBox>{error}</ErrorBox>;
  return (
    <div className="space-y-4">
      <Link href="/portal/learn" className="text-sm text-navy-700">← Back</Link>
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-navy-900">{q.title}</h1>
        {left !== null && !result && <span className={cx('flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold', left < 60 ? 'bg-red-100 text-red-700' : 'bg-navy-50 text-navy-900')}><Timer className="h-4 w-4" />{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}
      </div>
      {result && (
        <Card className="border-gold-400">
          <div className="text-center"><div className="text-4xl font-extrabold text-navy-900">{result.percent}%</div><div className="text-sm text-slate-500">{result.score} of {result.total} correct</div></div>
        </Card>
      )}
      {q.questions.map((qq: any, i: number) => {
        const r = result?.results[i];
        return (
          <Card key={qq.id}>
            <div className="mb-3 font-medium">{i + 1}. {qq.text}</div>
            <div className="space-y-2">
              {qq.options.map((o: string, k: number) => (
                <button key={k} disabled={!!result} onClick={() => { const a = [...answers]; a[i] = k; setAnswers(a); }}
                  className={cx('flex w-full items-center justify-between rounded-lg border px-4 py-2.5 text-left text-sm',
                    r ? (k === r.correct ? 'border-emerald-500 bg-emerald-50' : k === r.chosen ? 'border-red-400 bg-red-50' : 'border-slate-200')
                      : answers[i] === k ? 'border-navy-900 bg-navy-50' : 'border-slate-200 hover:bg-slate-50')}>
                  <span><b className="mr-2">{'ABCDEF'[k]}.</b>{o}</span>
                  {r && k === r.correct && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
                  {r && k === r.chosen && !r.isCorrect && <XCircle className="h-4 w-4 text-red-500" />}
                </button>
              ))}
            </div>
            {r?.explanation && <p className="mt-3 rounded-lg bg-gold-50 p-3 text-sm">{r.explanation}</p>}
          </Card>
        );
      })}
      {!result ? <Button className="w-full" onClick={submit} disabled={answers.filter((a) => a !== undefined).length === 0}>Submit answers</Button>
        : <Button className="w-full" variant="outline" onClick={() => { setResult(null); setAnswers([]); if (q.timeLimitMin) setLeft(q.timeLimitMin * 60); }}>Try again</Button>}
    </div>
  );
}
