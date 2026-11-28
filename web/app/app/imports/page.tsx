'use client';
import { useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { api } from '@/lib/api';
import { classOptions, useRefs } from '@/components/RefData';
import { Button, Card, ErrorBox, Field, PageHeader, Select, Table, Td, useToast } from '@/components/ui';

export default function Imports() {
  return (
    <>
      <PageHeader title="Import Data" subtitle="Moving from another system? Upload its Excel/CSV exports — Kilelo detects the columns for you." />
      <div className="grid gap-6 lg:grid-cols-2"><StudentsImport /><MarksImport /></div>
    </>
  );
}

function StudentsImport() {
  const { classes, reload } = useRefs();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [classId, setClassId] = useState('');
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(dry: boolean) {
    if (!file) return;
    setBusy(true); setErr('');
    try { const r = await api.upload(`/imports/students?classId=${classId}${dry ? '&dryRun=1' : ''}`, file); setRes({ ...r, dry }); if (!dry) { toast(`${r.imported} students imported`); reload(); } }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Card title="Students" actions={<Button size="sm" variant="ghost" onClick={() => api.open('/imports/templates/students', 'kilelo-students-template.xlsx')}><FileSpreadsheet className="h-4 w-4" />Template</Button>}>
      <p className="mb-3 text-sm text-slate-600">Columns recognised: ADM NO, NAME (or FIRST/LAST), GENDER, STREAM (e.g. “3E”, “Form 3 East”), PARENT, PHONE, KCPE, UPI. Re-importing updates existing students.</p>
      <div className="space-y-3">
        <Field label="File (.xlsx, .xls, .csv)"><input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} className="text-sm" /></Field>
        <Field label="Class (optional)" hint="If the stream column only has names like “East”"><Select value={classId} onChange={(e) => setClassId(e.target.value)} placeholder="—" options={classOptions(classes)} /></Field>
        <div className="flex gap-2"><Button variant="outline" disabled={!file} loading={busy} onClick={() => run(true)}>Preview</Button><Button disabled={!file} loading={busy} onClick={() => run(false)}><Upload className="h-4 w-4" />Import</Button></div>
        <ErrorBox>{err}</ErrorBox>
        {res && <Result res={res} kind="students" />}
      </div>
    </Card>
  );
}

function MarksImport() {
  const exams = useApi<any[]>('/exams');
  const toast = useToast();
  const [examId, setExam] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(dry: boolean) {
    if (!file || !examId) return;
    setBusy(true); setErr('');
    try { const r = await api.upload(`/imports/marks/${examId}${dry ? '?dryRun=1' : ''}`, file); setRes({ ...r, dry }); if (!dry) toast(`${r.saved} marks imported`); }
    catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  }
  return (
    <Card title="Exam marks" actions={examId && <Button size="sm" variant="ghost" onClick={() => api.open(`/imports/templates/marks?examId=${examId}`, 'kilelo-marks-template.xlsx')}><FileSpreadsheet className="h-4 w-4" />Template</Button>}>
      <p className="mb-3 text-sm text-slate-600">One row per student: ADM NO plus a column per subject (ENG, KIS, MAT… or full names). “78A” reads as 78, “X” means absent. Total/mean/position columns are ignored — Kilelo recalculates them.</p>
      <div className="space-y-3">
        <Field label="Exam"><Select value={examId} onChange={(e) => setExam(e.target.value)} placeholder="Select…" options={(exams.data ?? []).map((e) => ({ value: e.id, label: `${e.class.name} — ${e.name} (T${e.term.number} ${e.term.year})` }))} /></Field>
        <Field label="File"><input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setRes(null); }} className="text-sm" /></Field>
        <div className="flex gap-2"><Button variant="outline" disabled={!file || !examId} loading={busy} onClick={() => run(true)}>Preview</Button><Button disabled={!file || !examId} loading={busy} onClick={() => run(false)}><Upload className="h-4 w-4" />Import</Button></div>
        <ErrorBox>{err}</ErrorBox>
        {res && <Result res={res} kind="marks" />}
      </div>
    </Card>
  );
}

function Result({ res, kind }: { res: any; kind: 'students' | 'marks' }) {
  return (
    <div className="rounded-lg bg-navy-50 p-4 text-sm">
      {kind === 'students'
        ? <div className="font-medium">{res.dry ? `${res.valid} of ${res.total} rows ready to import` : `${res.imported} imported of ${res.total}`}</div>
        : <div className="font-medium">{res.dry ? 'Subjects found: ' : `${res.saved} marks saved. Subjects: `}{res.subjects.join(', ')}</div>}
      {res.errors?.length > 0 && (
        <div className="mt-3 max-h-48 overflow-y-auto">
          <Table head={['Row', 'Problem']}>{res.errors.slice(0, 100).map((e: any, i: number) => <tr key={i}><Td>{e.row}</Td><Td className="text-red-700">{e.error}</Td></tr>)}</Table>
        </div>
      )}
      {res.dry && res.preview && (
        <div className="mt-3 max-h-48 overflow-y-auto">
          <Table head={['Adm', 'Name', 'Gender', 'Parent phone']}>{res.preview.map((p: any) => <tr key={p.admNo}><Td>{p.admNo}</Td><Td>{p.firstName} {p.lastName}</Td><Td>{p.gender}</Td><Td>{p.guardians[0]?.phone}</Td></tr>)}</Table>
        </div>
      )}
    </div>
  );
}
