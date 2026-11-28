'use client';
import { useEffect, useState } from 'react';
import { Plus, FileDown, Send, Trash2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api, fmtDate, kes } from '@/lib/api';
import { classOptions, useRefs } from '@/components/RefData';
import { Badge, Button, Card, Field, Input, Modal, PageHeader, Select, Spinner, Stat, Table, Tabs, Td, useToast } from '@/components/ui';

type Tab = 'payments' | 'balances' | 'structures' | 'unmatched';

export default function Fees() {
  const [tab, setTab] = useState<Tab>('payments');
  const sum = useApi<any>('/fees/summary');
  const s = sum.data;
  return (
    <>
      <PageHeader title="Fees & M-Pesa" subtitle="Parents pay to your paybill with the admission number as account — payments match automatically." />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Total billed" value={kes(s?.billed)} />
        <Stat label="Collected" value={kes(s?.paid)} accent hint={s?.billed ? `${Math.round((s.paid / s.billed) * 100)}%` : ''} />
        <Stat label="Outstanding" value={kes(s?.outstanding)} />
        <Stat label="Unmatched M-Pesa" value={s?.unmatched ?? 0} hint={s?.unmatched ? 'Needs assigning' : 'All matched'} />
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { value: 'payments', label: 'Payments' }, { value: 'balances', label: 'Balances' },
        { value: 'structures', label: 'Fee structures' }, { value: 'unmatched', label: `Unmatched${s?.unmatched ? ` (${s.unmatched})` : ''}` },
      ]} />
      {tab === 'payments' && <Payments onChange={sum.reload} />}
      {tab === 'balances' && <Balances />}
      {tab === 'structures' && <Structures />}
      {tab === 'unmatched' && <Unmatched onChange={sum.reload} />}
    </>
  );
}

function Payments({ onChange }: { onChange: () => void }) {
  const [q, setQ] = useState('');
  const list = useApi<any[]>(`/fees/payments?q=${encodeURIComponent(q)}`);
  const [open, setOpen] = useState(false);
  return (
    <Card pad={false} title="Recent payments" actions={<Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Record payment</Button>}>
      <div className="border-b p-4"><Input placeholder="Search reference, receipt or admission no." value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {list.loading ? <Spinner /> : (
        <Table head={['Date', 'Student', 'Amount', 'Method', 'Reference', 'Status', '']} empty={!list.data?.length}>
          {list.data?.map((p) => (
            <tr key={p.id}>
              <Td>{fmtDate(p.createdAt)}</Td>
              <Td>{p.studentName ? <>{p.studentName}<div className="text-xs text-slate-500">{p.admNo}</div></> : <span className="text-slate-400">— ({p.accountRef})</span>}</Td>
              <Td className="font-medium">{kes(p.amount)}</Td><Td>{p.method}</Td><Td className="font-mono text-xs">{p.reference ?? p.receiptNo}</Td>
              <Td><Badge tone={p.status === 'CONFIRMED' ? 'green' : p.status === 'UNMATCHED' ? 'amber' : 'red'}>{p.status}</Badge></Td>
              <Td>{p.studentId && <button className="text-xs underline" onClick={() => api.open(`/reports/fees/receipt/${p.id}`)}>Receipt</button>}</Td>
            </tr>
          ))}
        </Table>
      )}
      <RecordPayment open={open} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); list.reload(); onChange(); }} />
    </Card>
  );
}

function StudentPicker({ value, onChange }: { value: string; onChange: (id: string, label: string) => void }) {
  const [q, setQ] = useState('');
  const res = useApi<{ items: any[] }>(q.length >= 2 ? `/students?q=${encodeURIComponent(q)}&size=10` : null);
  const [label, setLabel] = useState('');
  return (
    <div className="relative">
      <Input value={value ? label : q} onChange={(e) => { setQ(e.target.value); onChange('', ''); }} placeholder="Type name or admission number" />
      {!value && q.length >= 2 && res.data && (
        <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border bg-white shadow-lg">
          {res.data.items.map((s) => (
            <button type="button" key={s.id} className="block w-full px-3 py-2 text-left text-sm hover:bg-navy-50"
              onClick={() => { const l = `${s.admNo} — ${s.firstName} ${s.lastName}`; setLabel(l); onChange(s.id, l); }}>
              {s.admNo} — {s.firstName} {s.lastName} <span className="text-xs text-slate-400">{s.className} {s.stream}</span>
            </button>
          ))}
          {!res.data.items.length && <div className="px-3 py-2 text-sm text-slate-400">No match</div>}
        </div>
      )}
    </div>
  );
}

function RecordPayment({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ studentId: '', amount: '', method: 'CASH', reference: '', payerName: '' });
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!f.studentId) return toast('Pick a student', 'err');
    setBusy(true);
    try {
      const p = await api.post('/fees/payments', { ...f, amount: Number(f.amount), reference: f.reference || undefined, payerName: f.payerName || undefined });
      toast(`Saved — receipt ${p.receiptNo}`); setF({ studentId: '', amount: '', method: 'CASH', reference: '', payerName: '' }); onSaved();
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  }
  return (
    <Modal open={open} onClose={onClose} title="Record payment">
      <form onSubmit={save} className="space-y-3">
        <Field label="Student"><StudentPicker value={f.studentId} onChange={(id) => setF({ ...f, studentId: id })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (KES)"><Input required type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
          <Field label="Method"><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={['CASH', 'BANK', 'CHEQUE', 'MPESA'].map((m) => ({ value: m, label: m }))} /></Field>
        </div>
        <Field label="Reference (bank slip, cheque, M-Pesa code)"><Input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label="Paid by"><Input value={f.payerName} onChange={(e) => setF({ ...f, payerName: e.target.value })} /></Field>
        <Button className="w-full" loading={busy}>Save & SMS receipt</Button>
      </form>
    </Modal>
  );
}

function Balances() {
  const { classes } = useRefs();
  const toast = useToast();
  const [classId, setClassId] = useState('');
  const [min, setMin] = useState('1');
  const list = useApi<any[]>(`/fees/balances?classId=${classId}&min=${min || 0}`);
  const total = (list.data ?? []).reduce((s, r) => s + r.balance, 0);
  return (
    <Card pad={false} title={`Balances — ${kes(total)} outstanding`} actions={<>
      <Button size="sm" variant="outline" onClick={() => api.open(`/reports/fees/balances?classId=${classId}`)}><FileDown className="h-4 w-4" />PDF</Button>
      <Button size="sm" variant="gold" onClick={async () => { const r = await api.post('/fees/reminders', { classId: classId || undefined, minBalance: Number(min) || 1 }); toast(`${r.sent} reminders sent`); }}><Send className="h-4 w-4" />SMS reminders</Button>
    </>}>
      <div className="flex flex-wrap gap-3 border-b p-4">
        <Select className="w-48" value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="All classes" options={classOptions(classes)} />
        <Input className="w-48" type="number" value={min} onChange={(e) => setMin(e.target.value)} placeholder="Minimum balance" />
      </div>
      {list.loading ? <Spinner /> : (
        <Table head={['Adm', 'Name', 'Class', 'Billed', 'Paid', 'Balance', '']} empty={!list.data?.length}>
          {list.data?.map((r) => (
            <tr key={r.studentId}><Td className="font-mono text-xs">{r.admNo}</Td><Td>{r.name}</Td><Td>{r.className} {r.stream}</Td><Td>{kes(r.billed)}</Td><Td>{kes(r.paid)}</Td>
              <Td className={r.balance > 0 ? 'font-semibold text-red-600' : 'text-emerald-600'}>{kes(r.balance)}</Td>
              <Td><button className="text-xs underline" onClick={() => api.open(`/reports/fees/statement/${r.studentId}`)}>Statement</button></Td></tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

function Structures() {
  const { classes, terms } = useRefs();
  const toast = useToast();
  const current = terms.find((t) => t.current);
  const [termId, setTermId] = useState('');
  useEffect(() => { if (current && !termId) setTermId(current.id); }, [current, termId]);
  const list = useApi<any[]>(termId ? `/fees/structures?termId=${termId}` : null);
  const [edit, setEdit] = useState<{ classId: string; items: { name: string; amount: string }[] } | null>(null);

  async function save() {
    if (!edit) return;
    try {
      await api.post('/fees/structures', { termId, classId: edit.classId, items: edit.items.filter((i) => i.name).map((i) => ({ name: i.name, amount: Number(i.amount) || 0 })) });
      toast('Fee structure saved'); setEdit(null); list.reload();
    } catch (e: any) { toast(e.message, 'err'); }
  }
  async function invoice(id: string) {
    try { const r = await api.post(`/fees/structures/${id}/invoice`); toast(`Billed ${r.invoiced} students ${kes(r.amount)} each`); } catch (e: any) { toast(e.message, 'err'); }
  }

  return (
    <Card title="Fee structures" actions={<Select className="w-44" value={termId} onChange={(e) => setTermId(e.target.value)} options={terms.map((t) => ({ value: t.id, label: `Term ${t.number} ${t.year}` }))} />}>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {classes.map((c) => {
          const fs = list.data?.find((x) => x.classId === c.id);
          return (
            <div key={c.id} className="rounded-lg border border-navy-50 p-4">
              <div className="flex items-center justify-between"><div className="font-semibold text-navy-900">{c.name}</div><div className="font-bold">{fs ? kes(fs.total) : '—'}</div></div>
              <ul className="mt-2 space-y-0.5 text-sm text-slate-600">{fs?.items.map((i: any) => <li key={i.name} className="flex justify-between"><span>{i.name}</span><span>{kes(i.amount)}</span></li>)}</ul>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEdit({ classId: c.id, items: (fs?.items ?? [{ name: 'Tuition', amount: 0 }]).map((i: any) => ({ name: i.name, amount: String(i.amount) })) })}>{fs ? 'Edit' : 'Set up'}</Button>
                {fs && <Button size="sm" onClick={() => invoice(fs.id)}>Bill students</Button>}
              </div>
            </div>
          );
        })}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Fee structure — ${classes.find((c) => c.id === edit?.classId)?.name ?? ''}`}>
        <div className="space-y-2">
          {edit?.items.map((it, i) => (
            <div key={i} className="flex gap-2">
              <Input placeholder="Vote head" value={it.name} onChange={(e) => { const items = [...edit.items]; items[i] = { ...it, name: e.target.value }; setEdit({ ...edit, items }); }} />
              <Input className="w-36" type="number" value={it.amount} onChange={(e) => { const items = [...edit.items]; items[i] = { ...it, amount: e.target.value }; setEdit({ ...edit, items }); }} />
              <Button variant="ghost" onClick={() => setEdit({ ...edit, items: edit.items.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => edit && setEdit({ ...edit, items: [...edit.items, { name: '', amount: '' }] })}><Plus className="h-4 w-4" />Add vote head</Button>
          <div className="pt-2 text-right font-semibold">Total: {kes(edit?.items.reduce((s, i) => s + (Number(i.amount) || 0), 0))}</div>
          <Button className="w-full" onClick={save}>Save</Button>
        </div>
      </Modal>
    </Card>
  );
}

function Unmatched({ onChange }: { onChange: () => void }) {
  const toast = useToast();
  const list = useApi<any[]>('/fees/payments?status=UNMATCHED');
  const [pick, setPick] = useState<Record<string, string>>({});
  return (
    <Card pad={false} title="M-Pesa payments with an unknown account number">
      <Table head={['Date', 'Amount', 'Paid by', 'Account entered', 'M-Pesa code', 'Assign to']} empty={!list.data?.length}>
        {list.data?.map((p) => (
          <tr key={p.id}>
            <Td>{fmtDate(p.createdAt)}</Td><Td className="font-medium">{kes(p.amount)}</Td><Td>{p.payerName}<div className="text-xs text-slate-500">{p.phone}</div></Td>
            <Td className="font-mono">{p.accountRef}</Td><Td className="font-mono text-xs">{p.reference}</Td>
            <Td><div className="flex gap-2"><div className="w-64"><StudentPicker value={pick[p.id] ?? ''} onChange={(id) => setPick({ ...pick, [p.id]: id })} /></div>
              <Button size="sm" disabled={!pick[p.id]} onClick={async () => { await api.post(`/fees/payments/${p.id}/assign`, { studentId: pick[p.id] }); toast('Assigned & receipt sent'); list.reload(); onChange(); }}>Assign</Button></div></Td>
          </tr>
        ))}
      </Table>
    </Card>
  );
}
