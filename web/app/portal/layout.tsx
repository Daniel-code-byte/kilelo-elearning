'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { Home, BookOpen, LogOut } from 'lucide-react';
import { getSession, isStaff, Session, setSession } from '@/lib/api';
import { Logo } from '@/components/Logo';
import { cx } from '@/components/ui';

export default function PortalLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [s, setS] = useState<Session | null>(null);
  useEffect(() => {
    const sess = getSession();
    if (!sess) return router.replace('/login');
    if (isStaff(sess.user.role)) return router.replace('/app');
    setS(sess);
  }, [router]);
  if (!s) return null;
  const student = s.user.role === 'STUDENT';
  return (
    <div className="min-h-screen pb-20">
      <header className="bg-navy-900">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <Logo light size={24} />
          <div className="text-right text-xs text-navy-100"><div className="font-semibold text-white">{s.user.name}</div>{s.school?.name}</div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl p-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t bg-white">
        <div className="mx-auto flex max-w-4xl justify-around py-2 text-xs">
          <Link href="/portal" className={cx('flex flex-col items-center gap-0.5 px-4', path === '/portal' || path.startsWith('/portal/student') ? 'text-navy-900 font-semibold' : 'text-slate-500')}><Home className="h-5 w-5" />Home</Link>
          {student && <Link href="/portal/learn" className={cx('flex flex-col items-center gap-0.5 px-4', path.startsWith('/portal/learn') || path.startsWith('/portal/lesson') || path.startsWith('/portal/quiz') ? 'text-navy-900 font-semibold' : 'text-slate-500')}><BookOpen className="h-5 w-5" />Learn</Link>}
          <button onClick={() => { setSession(null); router.replace('/login'); }} className="flex flex-col items-center gap-0.5 px-4 text-slate-500"><LogOut className="h-5 w-5" />Log out</button>
        </div>
      </nav>
    </div>
  );
}
