'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, isStaff, Session, setSession } from '@/lib/api';
import { Button, ErrorBox, Field, Input, Tabs } from '@/components/ui';
import { Logo } from '@/components/Logo';

type Mode = 'staff' | 'parent' | 'student';

export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('staff');
  const [identifier, setId] = useState('');
  const [password, setPw] = useState('');
  const [schoolCode, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const s = await api.post<Session>('/auth/login', { identifier, password, schoolCode: schoolCode || undefined });
      setSession(s);
      router.replace(s.user.role === 'SUPER_ADMIN' ? '/app/platform' : isStaff(s.user.role) ? '/app' : '/portal');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-navy-900 p-10 md:flex">
        <Logo light />
        <div>
          <h2 className="text-3xl font-bold text-white">Results, learning and fees — one place.</h2>
          <p className="mt-3 text-navy-200">Log in to see today’s attendance, this term’s collections and how every class is performing.</p>
        </div>
        <p className="text-xs text-navy-200">Demo: admin@demo.kilelo.app / Kilelo@2026 • Parent 0712000001 / 123456 (code demo) • Student 3001 / 123456 (code demo)</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div className="md:hidden"><Logo /></div>
          <h1 className="text-2xl font-bold text-navy-900">Welcome back</h1>
          <Tabs value={mode} onChange={(m) => { setMode(m); setErr(''); }} tabs={[{ value: 'staff', label: 'Staff' }, { value: 'parent', label: 'Parent' }, { value: 'student', label: 'Student' }]} />
          <Field label={mode === 'staff' ? 'Email or phone' : mode === 'parent' ? 'Phone number' : 'Admission number'}>
            <Input value={identifier} onChange={(e) => setId(e.target.value)} required autoFocus placeholder={mode === 'staff' ? 'you@school.ac.ke' : mode === 'parent' ? '07XX XXX XXX' : 'e.g. 3001'} />
          </Field>
          {mode !== 'staff' && (
            <Field label="School code"><Input value={schoolCode} onChange={(e) => setCode(e.target.value)} required placeholder="e.g. demo" /></Field>
          )}
          <Field label={mode === 'staff' ? 'Password' : 'PIN'}><Input type="password" value={password} onChange={(e) => setPw(e.target.value)} required /></Field>
          <ErrorBox>{err}</ErrorBox>
          <Button className="w-full" loading={busy}>Log in</Button>
          <p className="text-center text-sm text-slate-500">New school? <Link href="/register" className="font-medium text-navy-900 underline">Start a free trial</Link></p>
        </form>
      </div>
    </div>
  );
}
