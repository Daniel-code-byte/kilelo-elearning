'use client';
import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { classOptions, streamOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, Field, PageHeader, Select, Table, Td, Textarea, useToast } from '@/components/ui';

export default function Messages() {
  const { classes } = useRefs();
  const toast = useToast();
  const log = useApi<any[]>('/messages?limit=200');
  const [type, setType] = useState('ALL_PARENTS');
  const [classId, setClassId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [phones, setPhones] = useState('');
  const [channel, setChannel] = useState('SMS');
  const [body, setBody] = useState('');
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const audience = { type, classId: classId || undefined, streamId: streamId || undefined, phones: type === 'CUSTOM' ? phones.split(/[\s,]+/).filter(Boolean) : undefined };

  useEffect(() => {
    setCount(null);
    const t = setTimeout(() => api.post('/messages/preview-audience', audience).then((r) => setCount(r.count)).catch(() => {}), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, classId, streamId, phones]);

  async function send() {
    setBusy(true);
    try { const r = await api.post('/messages', { channel, audience, body }); toast(`${r.sent} of ${r.total} sent`); setBody(''); log.reload(); }
    catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  const sms = Math.max(1, Math.ceil(body.length / 160));

  return (
    <>
      <PageHeader title="Messages" subtitle="SMS (Africa's Talking) and WhatsApp to parents and staff. Every message is logged." />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card title="New message" className="lg:col-span-2">
          <div className="space-y-3">
            <Field label="Send to"><Select value={type} onChange={(e) => setType(e.target.value)} options={[
              { value: 'ALL_PARENTS', label: 'All parents' }, { value: 'CLASS', label: 'Parents of a class' }, { value: 'STREAM', label: 'Parents of a stream' },
              { value: 'STAFF', label: 'All staff' }, { value: 'CUSTOM', label: 'Custom numbers' }]} /></Field>
            {type === 'CLASS' && <Field label="Class"><Select value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="Select…" options={classOptions(classes)} /></Field>}
            {type === 'STREAM' && <Field label="Stream"><Select value={streamId} onChange={(e) => setStreamId(e.target.value)} placeholder="Select…" options={streamOptions(classes)} /></Field>}
            {type === 'CUSTOM' && <Field label="Phone numbers" hint="Separate with commas or new lines"><Textarea rows={3} value={phones} onChange={(e) => setPhones(e.target.value)} /></Field>}
            <Field label="Channel"><Select value={channel} onChange={(e) => setChannel(e.target.value)} options={[{ value: 'SMS', label: 'SMS' }, { value: 'WHATSAPP', label: 'WhatsApp' }]} /></Field>
            <Field label={`Message — ${body.length} chars, ${sms} SMS each`}><Textarea rows={5} maxLength={918} value={body} onChange={(e) => setBody(e.target.value)} placeholder="e.g. Dear parent, school closes on Friday 28th at 12 noon." /></Field>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-500">{count === null ? 'Counting…' : `${count} recipients`}</span>
              <Button onClick={send} loading={busy} disabled={!body || !count}><Send className="h-4 w-4" />Send</Button>
            </div>
          </div>
        </Card>
        <Card title="Message log" className="lg:col-span-3" pad={false}>
          <Table head={['Time', 'To', 'Message', 'Status']} empty={!log.data?.length}>
            {log.data?.map((m) => (
              <tr key={m.id}><Td className="whitespace-nowrap text-xs">{new Date(m.createdAt).toLocaleString('en-KE')}</Td><Td className="text-xs">{m.channel} {m.to}</Td>
                <Td className="max-w-md truncate text-xs" title={m.body}>{m.body}</Td>
                <Td><Badge tone={m.status === 'SENT' ? 'green' : m.status === 'SIMULATED' ? 'navy' : 'red'}>{m.status}</Badge></Td></tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
