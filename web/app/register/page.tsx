'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, Session, setSession } from '@/lib/api';
import { Button, ErrorBox, Field, Input, Select } from '@/components/ui';
import { Logo } from '@/components/Logo';

export default function Register() {
  const router = useRouter();
  const [f, setF] = useState({ schoolName: '', county: '', level: 'SECONDARY', phone: '', adminName: '', email: '', password: '', streams: 'East, West' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const s = await api.post<Session>('/auth/register-school', { ...f, streams: f.streams.split(',').map((x) => x.trim()).filter(Boolean) });
      setSession(s);
      router.replace('/app');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="min-h-screen bg-navy-50 py-10">
      <form onSubmit={submit} className="mx-auto max-w-xl space-y-5 rounded-2xl bg-white p-8 shadow-card">
        <Logo />
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Register your school</h1>
          <p className="text-sm text-slate-500">30-day free trial. Classes, streams, subjects and grading are set up for you.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="School name"><Input required value={f.schoolName} onChange={set('schoolName')} placeholder="e.g. Maralal High School" /></Field></div>
          <Field label="County"><Input value={f.county} onChange={set('county')} /></Field>
          <Field label="Level">
            <Select value={f.level} onChange={set('level')} options={[
              { value: 'SECONDARY', label: 'Senior / Secondary' }, { value: 'JUNIOR', label: 'Junior School (G7–9)' },
              { value: 'PRIMARY', label: 'Primary (G1–6)' }, { value: 'MIXED', label: 'Comprehensive (G1–9)' },
            ]} />
          </Field>
          <Field label="School phone"><Input value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Streams per class" hint="Comma separated"><Input value={f.streams} onChange={set('streams')} /></Field>
          <div className="sm:col-span-2 border-t pt-4 text-sm font-semibold text-navy-900">Administrator account</div>
          <Field label="Your name"><Input required value={f.adminName} onChange={set('adminName')} /></Field>
          <Field label="Email"><Input required type="email" value={f.email} onChange={set('email')} /></Field>
          <Field label="Password" hint="At least 8 characters"><Input required type="password" minLength={8} value={f.password} onChange={set('password')} /></Field>
        </div>
        <ErrorBox>{err}</ErrorBox>
        <Button className="w-full" variant="gold" loading={busy}>Create school</Button>
        <p className="text-center text-sm text-slate-500">Already registered? <Link href="/login" className="font-medium text-navy-900 underline">Log in</Link></p>
      </form>
    </div>
  );
}
