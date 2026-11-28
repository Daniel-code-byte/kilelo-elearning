'use client';
import { useEffect, useState } from 'react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { Badge, Button, Card, Field, Input, PageHeader, Spinner, useToast } from '@/components/ui';

export default function Settings() {
  const { data, loading, reload } = useApi<any>('/school');
  const toast = useToast();
  const [f, setF] = useState<Record<string, string>>({});
  const [aiStatus, setAiStatus] = useState<{ llm: boolean; model: string | null } | null>(null);
  useEffect(() => { if (data) setF({ name: data.name ?? '', county: data.county ?? '', phone: data.phone ?? '', email: data.email ?? '', motto: data.motto ?? '', address: data.address ?? '', lateAfter: data.lateAfter ?? '08:00', smsSenderId: data.smsSenderId ?? '', mpesaShortcode: data.mpesaShortcode ?? '' }); }, [data]);
  useEffect(() => { api.post('/ai/status').then(setAiStatus).catch(() => {}); }, []);
  if (loading || !data) return <Spinner />;
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function save(extra: Record<string, string> = {}) {
    const body = Object.fromEntries(Object.entries({ ...f, ...extra }).filter(([, v]) => v !== ''));
    try { await api.patch('/school', body); toast('Settings saved'); reload(); } catch (e: any) { toast(e.message, 'err'); }
  }
  return (
    <>
      <PageHeader title="Settings" subtitle={`School code: ${data.code} • Plan: ${data.plan}${data.planExpiresAt ? ` until ${new Date(data.planExpiresAt).toLocaleDateString()}` : ''}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="School profile" actions={<Button size="sm" onClick={() => save()}>Save</Button>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><Field label="Name"><Input value={f.name ?? ''} onChange={set('name')} /></Field></div>
            <Field label="County"><Input value={f.county ?? ''} onChange={set('county')} /></Field>
            <Field label="Phone"><Input value={f.phone ?? ''} onChange={set('phone')} /></Field>
            <Field label="Email"><Input value={f.email ?? ''} onChange={set('email')} /></Field>
            <Field label="Address"><Input value={f.address ?? ''} onChange={set('address')} /></Field>
            <div className="sm:col-span-2"><Field label="Motto (printed on report forms)"><Input value={f.motto ?? ''} onChange={set('motto')} /></Field></div>
            <Field label="Late after (biometric)" hint="24h, e.g. 07:45"><Input value={f.lateAfter ?? ''} onChange={set('lateAfter')} /></Field>
            <Field label="SMS sender ID" hint="Registered with Africa's Talking"><Input value={f.smsSenderId ?? ''} onChange={set('smsSenderId')} /></Field>
          </div>
        </Card>
        <Card title={<>M-Pesa (Daraja) {data.mpesaConfigured ? <Badge tone="green">Configured</Badge> : <Badge tone="amber">Not configured</Badge>}</>}>
          <MpesaForm shortcode={f.mpesaShortcode ?? ''} onSave={(v) => save(v)} />
          <div className="mt-4 rounded-lg bg-navy-50 p-3 text-xs text-slate-600">
            Parents pay with <b>Paybill {data.mpesaShortcode ?? '—'}</b>, <b>Account = admission number</b>. After saving keys, click “Register C2B URLs” once so Safaricom sends confirmations to Kilelo.
          </div>
          <Button className="mt-3" size="sm" variant="outline" onClick={async () => { try { const r = await api.post('/fees/mpesa/register-c2b'); toast(r.ResponseDescription ?? 'Registered'); } catch (e: any) { toast(e.message, 'err'); } }}>Register C2B URLs</Button>
        </Card>
        <Card title="AI assistant">
          <p className="text-sm text-slate-600">Report-form comments are generated instantly by Kilelo’s built-in rules. With an Anthropic API key on the server, Kilelo can also use Claude for richer comments and to generate quiz questions.</p>
          <div className="mt-3">{aiStatus?.llm ? <Badge tone="green">Claude enabled — {aiStatus.model}</Badge> : <Badge>Rules only — set ANTHROPIC_API_KEY on the server</Badge>}</div>
        </Card>
        <Card title="Your account"><ChangePassword /></Card>
      </div>
    </>
  );
}

function MpesaForm({ shortcode, onSave }: { shortcode: string; onSave: (v: Record<string, string>) => void }) {
  const [m, setM] = useState({ mpesaShortcode: shortcode, mpesaConsumerKey: '', mpesaConsumerSecret: '', mpesaPasskey: '' });
  useEffect(() => setM((x) => ({ ...x, mpesaShortcode: shortcode })), [shortcode]);
  return (
    <div className="grid gap-3">
      <Field label="Paybill / shortcode"><Input value={m.mpesaShortcode} onChange={(e) => setM({ ...m, mpesaShortcode: e.target.value })} /></Field>
      <Field label="Consumer key"><Input type="password" placeholder="•••• (leave blank to keep)" value={m.mpesaConsumerKey} onChange={(e) => setM({ ...m, mpesaConsumerKey: e.target.value })} /></Field>
      <Field label="Consumer secret"><Input type="password" placeholder="••••" value={m.mpesaConsumerSecret} onChange={(e) => setM({ ...m, mpesaConsumerSecret: e.target.value })} /></Field>
      <Field label="Passkey (STK push)"><Input type="password" placeholder="••••" value={m.mpesaPasskey} onChange={(e) => setM({ ...m, mpesaPasskey: e.target.value })} /></Field>
      <Button size="sm" onClick={() => onSave(m)}>Save M-Pesa settings</Button>
    </div>
  );
}

function ChangePassword() {
  const toast = useToast();
  const [c, setC] = useState({ current: '', next: '' });
  return (
    <div className="space-y-3">
      <Field label="Current password"><Input type="password" value={c.current} onChange={(e) => setC({ ...c, current: e.target.value })} /></Field>
      <Field label="New password"><Input type="password" value={c.next} onChange={(e) => setC({ ...c, next: e.target.value })} /></Field>
      <Button size="sm" onClick={async () => { try { await api.post('/auth/change-password', c); toast('Password changed'); setC({ current: '', next: '' }); } catch (e: any) { toast(e.message, 'err'); } }}>Change password</Button>
    </div>
  );
}
