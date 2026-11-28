'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { Markdown, Video } from '@/components/Markdown';
import { Button, Card, ErrorBox, Spinner, useToast } from '@/components/ui';

export default function LessonView() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data: l, loading, error } = useApi<any>(`/elearning/lessons/${id}`);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox>{error}</ErrorBox>;
  return (
    <div className="space-y-4">
      <Link href="/portal/learn" className="text-sm text-navy-700">← All lessons</Link>
      <Card>
        <div className="mb-2 text-xs uppercase tracking-wide text-gold-600">{l.subject.name}{l.topic ? ` • ${l.topic.name}` : ''}</div>
        <Video url={l.videoUrl} />
        <div className="mt-4"><Markdown text={l.content} /></div>
        {l.attachmentUrl && <a href={l.attachmentUrl} target="_blank" className="mt-4 inline-block text-sm underline">Download notes</a>}
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button onClick={async () => { await api.post(`/elearning/lessons/${id}/complete`); toast('Marked as done ✓'); }}>Mark as done</Button>
        {l.quizzes.map((q: any) => <Link key={q.id} href={`/portal/quiz/${q.id}`}><Button variant="gold">Take quiz: {q.title}</Button></Link>)}
      </div>
    </div>
  );
}
