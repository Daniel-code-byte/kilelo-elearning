'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import {
  LayoutDashboard, Users, UserCog, BookMarked, ClipboardList, Award, CalendarCheck, Wallet, MessageSquare, GraduationCap,
  AlertTriangle, Upload, Settings, LogOut, Building2, Menu, X,
} from 'lucide-react';
import { getSession, isStaff, Role, Session, setSession } from '@/lib/api';
import { Logo } from '@/components/Logo';
import { RefDataProvider } from '@/components/RefData';
import { cx } from '@/components/ui';

const NAV: { href: string; label: string; icon: any; roles?: Role[] }[] = [
  { href: '/app', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/app/students', label: 'Students', icon: Users },
  { href: '/app/exams', label: 'Exams & Analysis', icon: ClipboardList },
  { href: '/app/cbc', label: 'CBC Assessment', icon: Award },
  { href: '/app/attendance', label: 'Attendance', icon: CalendarCheck },
  { href: '/app/elearning', label: 'E-Learning', icon: GraduationCap },
  { href: '/app/fees', label: 'Fees & M-Pesa', icon: Wallet, roles: ['ADMIN', 'PRINCIPAL', 'BURSAR'] },
  { href: '/app/messages', label: 'Messages', icon: MessageSquare, roles: ['ADMIN', 'PRINCIPAL', 'BURSAR'] },
  { href: '/app/at-risk', label: 'At-Risk Learners', icon: AlertTriangle, roles: ['ADMIN', 'PRINCIPAL', 'TEACHER'] },
  { href: '/app/staff', label: 'Staff', icon: UserCog, roles: ['ADMIN', 'PRINCIPAL'] },
  { href: '/app/academics', label: 'Classes & Subjects', icon: BookMarked, roles: ['ADMIN', 'PRINCIPAL'] },
  { href: '/app/imports', label: 'Import Data', icon: Upload, roles: ['ADMIN', 'PRINCIPAL'] },
  { href: '/app/settings', label: 'Settings', icon: Settings, roles: ['ADMIN', 'PRINCIPAL'] },
];

export default function AppLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [s, setS] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  const [actAs, setActAs] = useState<string | null>(null);

  useEffect(() => {
    const sess = getSession();
    if (!sess) { router.replace('/login'); return; }
    if (!isStaff(sess.user.role)) { router.replace('/portal'); return; }
    setS(sess);
    setActAs(sessionStorage.getItem('kilelo.actAs'));
  }, [router]);
  useEffect(() => setOpen(false), [path]);

  if (!s) return null;
  const role = s.user.role;
  const superNoSchool = role === 'SUPER_ADMIN' && !actAs;
  const items = superNoSchool ? [] : NAV.filter((n) => !n.roles || role === 'SUPER_ADMIN' || n.roles.includes(role));

  const logout = () => { setSession(null); sessionStorage.removeItem('kilelo.actAs'); router.replace('/login'); };

  const sidebar = (
    <aside className={cx('fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-900 transition-transform md:translate-x-0', open ? 'translate-x-0' : '-translate-x-full')}>
      <div className="flex items-center justify-between px-5 py-5">
        <Logo light />
        <button className="md:hidden text-white" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <div className="mx-4 mb-4 rounded-lg bg-navy-800 px-3 py-2">
        <div className="truncate text-sm font-semibold text-white">{s.school?.name ?? 'Kilelo Platform'}</div>
        <div className="text-xs text-navy-200">{s.user.name} • {role.replace('_', ' ').toLowerCase()}</div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {role === 'SUPER_ADMIN' && (
          <Link href="/app/platform" className={cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', path === '/app/platform' ? 'bg-gold-500 text-navy-950 font-semibold' : 'text-navy-100 hover:bg-navy-800')}>
            <Building2 className="h-4 w-4" /> Schools
          </Link>
        )}
        {items.map((n) => {
          const active = n.href === '/app' ? path === '/app' : path.startsWith(n.href);
          return (
            <Link key={n.href} href={n.href} className={cx('flex items-center gap-3 rounded-lg px-3 py-2 text-sm', active ? 'bg-gold-500 text-navy-950 font-semibold' : 'text-navy-100 hover:bg-navy-800')}>
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="m-3 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-navy-100 hover:bg-navy-800"><LogOut className="h-4 w-4" /> Log out</button>
    </aside>
  );

  return (
    <RefDataProvider key={actAs ?? 'own'}>
      <div className="min-h-screen">
        {sidebar}
        {open && <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setOpen(false)} />}
        <div className="md:pl-64">
          <div className="no-print sticky top-0 z-20 flex items-center gap-3 border-b bg-white/90 px-4 py-3 backdrop-blur md:hidden">
            <button onClick={() => setOpen(true)} aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <Logo size={22} />
          </div>
          <main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main>
        </div>
      </div>
    </RefDataProvider>
  );
}
