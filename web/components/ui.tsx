'use client';
import clsx from 'clsx';
import { X, Loader2 } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';

export const cx = clsx;

export function Button({ variant = 'primary', size = 'md', loading, className, children, ...p }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'gold' | 'ghost' | 'outline' | 'danger'; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      {...p}
      disabled={p.disabled || loading}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2 text-sm',
        variant === 'primary' && 'bg-navy-900 text-white hover:bg-navy-700',
        variant === 'gold' && 'bg-gold-500 text-navy-950 hover:bg-gold-400',
        variant === 'ghost' && 'text-navy-900 hover:bg-navy-50',
        variant === 'outline' && 'border border-navy-100 bg-white text-navy-900 hover:bg-navy-50',
        variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ title, actions, children, className, pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={cx('rounded-xl bg-white shadow-card border border-navy-50', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-navy-50 px-5 py-3">
          <h3 className="font-semibold text-navy-900">{title}</h3>
          <div className="flex items-center gap-2">{actions}</div>
        </header>
      )}
      <div className={pad ? 'p-5' : ''}>{children}</div>
    </section>
  );
}

export function Stat({ label, value, hint, accent }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className={cx('rounded-xl p-5 shadow-card border', accent ? 'bg-navy-900 border-navy-900 text-white' : 'bg-white border-navy-50')}>
      <div className={cx('text-xs font-medium uppercase tracking-wide', accent ? 'text-navy-200' : 'text-slate-500')}>{label}</div>
      <div className={cx('mt-2 text-2xl font-bold', accent ? 'text-gold-400' : 'text-navy-900')}>{value}</div>
      {hint && <div className={cx('mt-1 text-xs', accent ? 'text-navy-200' : 'text-slate-500')}>{hint}</div>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-400">{hint}</span>}
    </label>
  );
}

const baseInput = 'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-ink outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100';
/** Full width unless the caller sets its own width (w-24, min-w-…, flex-1). */
const inputCls = (extra?: string) => cx(baseInput, !/(^|\s)(w-|flex-1)/.test(extra ?? '') && 'w-full', extra);
export const Input = (p: React.InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={inputCls(p.className)} />;
export const Textarea = (p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={inputCls(p.className)} />;
export function Select({ options, placeholder, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <select {...p} className={inputCls(p.className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function Badge({ children, tone = 'slate' }: { children: ReactNode; tone?: 'slate' | 'green' | 'red' | 'amber' | 'navy' | 'gold' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700', green: 'bg-emerald-50 text-emerald-700', red: 'bg-red-50 text-red-700',
    amber: 'bg-amber-50 text-amber-700', navy: 'bg-navy-50 text-navy-800', gold: 'bg-gold-100 text-gold-600',
  };
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>;
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-navy-50 text-left text-xs uppercase tracking-wide text-slate-500">
            {head.map((h, i) => <th key={i} className="px-4 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty && <Empty>No records yet.</Empty>}
    </div>
  );
}
export const Td = ({ children, className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) => <td {...p} className={cx('px-4 py-2.5', className)}>{children}</td>;

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-10 text-center text-sm text-slate-400">{children}</div>;
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return <div className="flex items-center gap-2 py-10 justify-center text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{label}</div>;
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return children ? <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{children}</div> : null;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-navy-950/40 p-4 pt-16" onClick={onClose}>
      <div className={cx('w-full rounded-xl bg-white shadow-xl', wide ? 'max-w-3xl' : 'max-w-lg')} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h3 className="font-semibold text-navy-900">{title}</h3>
          <button onClick={onClose} className="rounded p-1 hover:bg-slate-100" aria-label="Close"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-navy-50">
      {tabs.map((t) => (
        <button key={t.value} onClick={() => onChange(t.value)}
          className={cx('whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium', value === t.value ? 'border-gold-500 text-navy-900' : 'border-transparent text-slate-500 hover:text-navy-900')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

export function gradeTone(g: string): 'green' | 'navy' | 'amber' | 'red' | 'slate' {
  if (/^A|^EE/.test(g)) return 'green';
  if (/^B|^ME/.test(g)) return 'navy';
  if (/^C|^AE/.test(g)) return 'amber';
  if (/^D|^E$|^BE/.test(g)) return 'red';
  return 'slate';
}

// ───── toasts ─────
type Toast = { id: number; text: string; tone: 'ok' | 'err' };
const ToastCtx = createContext<(text: string, tone?: 'ok' | 'err') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] space-y-2">
        {items.map((t) => (
          <div key={t.id} className={cx('rounded-lg px-4 py-3 text-sm shadow-lg', t.tone === 'ok' ? 'bg-navy-900 text-white' : 'bg-red-600 text-white')}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
