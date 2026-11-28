import Link from 'next/link';
import { BarChart3, BookOpen, Smartphone, Wallet, WifiOff, Fingerprint, Sparkles, FileSpreadsheet } from 'lucide-react';
import { Logo } from '@/components/Logo';

const features = [
  { icon: BarChart3, title: 'Exam analysis in seconds', text: 'Mean grades, positions, subject and stream analysis, value-added and merit lists — 8-4-4 and CBC.' },
  { icon: Sparkles, title: 'AI report comments', text: 'Every report form gets personal class-teacher and principal remarks, plus early warnings for at-risk learners.' },
  { icon: BookOpen, title: 'Learning that follows results', text: 'Weak topic in the exam? Kilelo recommends the matching lesson and quiz to that student automatically.' },
  { icon: Wallet, title: 'M-Pesa fees, auto-matched', text: 'Parents pay to your paybill with the admission number. Kilelo matches it, receipts by SMS and updates balances.' },
  { icon: WifiOff, title: 'Works offline', text: 'Teachers enter marks and attendance on the app with no network. It syncs when they are back online.' },
  { icon: Fingerprint, title: 'Biometric attendance', text: 'Connect fingerprint machines at the gate. Parents get an SMS when a child is absent.' },
  { icon: Smartphone, title: 'Parent & student app', text: 'Results, trends, fee balance, STK push payments, lessons and quizzes — in one app.' },
  { icon: FileSpreadsheet, title: 'Switch in one afternoon', text: 'Import students and past marks straight from your current system’s Excel exports.' },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Logo />
        <nav className="flex items-center gap-3 text-sm">
          <Link href="/login" className="rounded-lg px-4 py-2 font-medium text-navy-900 hover:bg-navy-50">Log in</Link>
          <Link href="/register" className="rounded-lg bg-navy-900 px-4 py-2 font-medium text-white hover:bg-navy-700">Start free trial</Link>
        </nav>
      </header>

      <section className="bg-navy-900">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-20 md:grid-cols-2">
          <div>
            <span className="rounded-full bg-gold-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-gold-400">Built for Kenyan schools</span>
            <h1 className="mt-5 text-4xl font-extrabold leading-tight text-white md:text-5xl">Take every learner to the <span className="text-gold-400">peak</span>.</h1>
            <p className="mt-5 text-lg text-navy-100">Kilelo brings exam analytics, CBC assessment, e-learning, M-Pesa fee collection and parent communication into one system that works even when the network doesn’t.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className="rounded-lg bg-gold-500 px-6 py-3 font-semibold text-navy-950 hover:bg-gold-400">Register your school</Link>
              <Link href="/login" className="rounded-lg border border-navy-600 px-6 py-3 font-semibold text-white hover:bg-navy-800">See the demo</Link>
            </div>
            <p className="mt-4 text-xs text-navy-200">Demo login: admin@demo.kilelo.app / Kilelo@2026</p>
          </div>
          <div className="rounded-2xl border border-navy-700 bg-navy-800 p-6 shadow-2xl">
            <div className="text-xs uppercase tracking-wide text-navy-200">Form 3 • Mid-Term</div>
            <div className="mt-2 flex items-end gap-6">
              <div><div className="text-5xl font-extrabold text-gold-400">B-</div><div className="text-sm text-navy-200">Mean grade</div></div>
              <div><div className="text-3xl font-bold text-white">+0.27</div><div className="text-sm text-navy-200">Value added</div></div>
            </div>
            <div className="mt-6 space-y-2">
              {[['Kiswahili', 86], ['English', 78], ['Biology', 66], ['Mathematics', 52], ['Chemistry', 48]].map(([s, v]) => (
                <div key={s as string} className="flex items-center gap-3 text-sm">
                  <span className="w-24 text-navy-100">{s}</span>
                  <div className="h-2 flex-1 rounded bg-navy-700"><div className="h-2 rounded bg-gold-500" style={{ width: `${v}%` }} /></div>
                  <span className="w-8 text-right text-white">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="text-3xl font-bold text-navy-900">Everything your school runs on</h2>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border border-navy-50 p-5">
              <f.icon className="h-6 w-6 text-gold-500" />
              <h3 className="mt-3 font-semibold text-navy-900">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-navy-50">
        <div className="mx-auto max-w-6xl px-6 py-16 text-center">
          <h2 className="text-2xl font-bold text-navy-900">Simple pricing per learner, per term</h2>
          <p className="mt-2 text-slate-600">30-day free trial. No setup fees. We migrate your data for you.</p>
          <Link href="/register" className="mt-6 inline-block rounded-lg bg-navy-900 px-6 py-3 font-semibold text-white">Get started</Link>
        </div>
      </section>
      <footer className="py-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} Kilelo</footer>
    </div>
  );
}
