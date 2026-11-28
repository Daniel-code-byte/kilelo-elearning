import { BadRequestException, Controller, Get, Module, NotFoundException, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import * as XLSX from 'xlsx';
import { and, eq } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, MANAGERS, Roles, SchoolId, STAFF } from '../common/auth';
import { normalizePhone } from '../common/phone';
import { StudentsModule, StudentsService } from './students.module';
import { ExamsModule, ExamsService } from './exams.module';

type Row = Record<string, unknown>;
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const cell = (v: unknown) => (v === undefined || v === null ? '' : String(v).trim());

/** Reads the first sheet; finds the header row (first row in the top 15 with an admission-number column). */
function readSheet(file: Express.Multer.File): { headers: string[]; rows: Row[] } {
  if (!file) throw new BadRequestException('Upload a file in the "file" field');
  const wb = XLSX.read(file.buffer, { type: 'buffer', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true });
  const hIdx = grid.slice(0, 15).findIndex((r) => r.some((c) => /adm|admission|reg\s*no|^adm/i.test(cell(c))));
  if (hIdx < 0) throw new BadRequestException('Could not find a header row with an admission number column (e.g. "ADM NO")');
  const headers = grid[hIdx].map(cell);
  const rows = grid.slice(hIdx + 1)
    .filter((r) => r.some((c) => cell(c) !== ''))
    .map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]])));
  return { headers, rows };
}

const find = (headers: string[], re: RegExp, not?: RegExp) => headers.find((h) => re.test(h) && !(not && not.test(h)));

@Controller('imports')
@Roles(...STAFF)
export class ImportsController {
  constructor(private students: StudentsService, private exams: ExamsService) {}

  /**
   * Import students from Excel/CSV — works with Zeraki, NEMIS and hand-made sheets.
   * Recognised columns: ADM NO, NAME (or FIRST/LAST), GENDER/SEX, STREAM/CLASS, PARENT/GUARDIAN, PHONE, KCPE/ENTRY, UPI.
   * ?classId=… lets a bare stream column ("East") map into that class. ?dryRun=1 previews.
   */
  @Post('students') @Roles(...MANAGERS)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async importStudents(@SchoolId() sid: string, @UploadedFile() file: Express.Multer.File, @Query('classId') classId?: string, @Query('dryRun') dryRun?: string) {
    const { headers, rows } = readSheet(file);
    const col = {
      adm: find(headers, /adm|admission|reg/i),
      name: find(headers, /^(student\s*)?(full\s*)?names?$/i),
      first: find(headers, /first/i), last: find(headers, /last|surname/i), middle: find(headers, /middle|other/i),
      gender: find(headers, /gender|sex/i),
      stream: find(headers, /stream|class|form|grade/i, /teacher/i),
      parent: find(headers, /parent|guardian|father|mother/i, /phone|tel|mobile|contact|no\.?$/i),
      phone: find(headers, /phone|tel|mobile|contact/i),
      entry: find(headers, /kcpe|kpsea|entry|marks/i),
      upi: find(headers, /upi|nemis|assessment\s*no/i),
    };
    if (!col.name && !col.first) throw new BadRequestException('Need a NAME column (or FIRST NAME / LAST NAME)');

    // stream lookup keys
    const streams = await db.query.streams.findMany({ where: eq(schema.streams.schoolId, sid), with: { class: true } });
    const key = new Map<string, string>();
    for (const s of streams) {
      const lvl = String(s.class.level);
      [s.class.name + s.name, `${lvl}${s.name}`, `${lvl}${s.name[0]}`, `f${lvl}${s.name}`, `g${lvl}${s.name}`, `form${lvl}${s.name}`, `grade${lvl}${s.name}`]
        .forEach((k) => key.set(norm(k), s.id));
      if (classId && s.classId === classId) key.set(norm(s.name), s.id);
    }
    if (streams.filter((s) => s.classId === classId).length === 1 && classId) key.set('', streams.find((s) => s.classId === classId)!.id);

    const ok: any[] = [];
    const errors: { row: number; error: string }[] = [];
    rows.forEach((r, i) => {
      const admNo = cell(r[col.adm!]);
      if (!admNo) return errors.push({ row: i + 2, error: 'Missing admission number' });
      let first = '', last = '';
      if (col.first) { first = cell(r[col.first]); last = [cell(r[col.middle ?? '']), cell(r[col.last ?? ''])].filter(Boolean).join(' '); }
      else { const parts = cell(r[col.name!]).split(/\s+/).filter(Boolean); first = parts[0] ?? ''; last = parts.slice(1).join(' ') || '-'; }
      if (!first) return errors.push({ row: i + 2, error: 'Missing name' });
      const sRaw = col.stream ? cell(r[col.stream]) : '';
      const streamId = key.get(norm(sRaw));
      if (col.stream && sRaw && !streamId) errors.push({ row: i + 2, error: `Unknown stream "${sRaw}" — student will be imported without a stream` });
      const g = cell(r[col.gender ?? '']).toUpperCase();
      const phone = cell(r[col.phone ?? '']);
      const entry = Number(cell(r[col.entry ?? '']));
      ok.push({
        admNo, firstName: titleCase(first), lastName: titleCase(last),
        gender: g.startsWith('M') || g === 'BOY' ? 'M' : g.startsWith('F') || g === 'GIRL' ? 'F' : undefined,
        streamId, upi: cell(r[col.upi ?? '']) || undefined, entryScore: Number.isFinite(entry) && entry > 0 ? entry : undefined,
        guardians: phone && normalizePhone(phone).length >= 12 ? [{ name: cell(r[col.parent ?? '']) || 'Parent', phone }] : [],
      });
    });

    if (dryRun === '1') return { columns: col, total: rows.length, valid: ok.length, errors, preview: ok.slice(0, 20) };
    let imported = 0;
    for (const s of ok) { await this.students.upsertStudent(sid, s); imported++; }
    return { columns: col, total: rows.length, imported, errors };
  }

  /**
   * Import marks for one exam. Columns: ADM NO + one column per subject (code like ENG/MAT or the full name).
   * Cells like "78", "78A" or "78 B+" read as 78; "X"/"ABS" = absent. TOTAL/MEAN/POS columns are ignored.
   */
  @Post('marks/:examId') @Roles(...MANAGERS)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async importMarks(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Param('examId') examId: string, @UploadedFile() file: Express.Multer.File, @Query('dryRun') dryRun?: string) {
    const exam = await db.query.exams.findFirst({ where: and(eq(schema.exams.id, examId), eq(schema.exams.schoolId, sid)), with: { class: true } });
    if (!exam) throw new NotFoundException('Exam not found');
    const { headers, rows } = readSheet(file);
    const admCol = find(headers, /adm|admission|reg/i)!;
    const subjects = await db.select().from(schema.subjects).where(and(eq(schema.subjects.schoolId, sid), eq(schema.subjects.curriculum, exam.class.curriculum)));
    const subjectCols = new Map<string, string>(); // header → subjectId
    for (const h of headers) {
      const n = norm(h);
      if (!n || /^(adm|admission|name|stream|class|total|tot|mean|avg|average|grade|grd|pos|position|points|pts|rank|dev|sbj|kcpe|vap)/.test(n)) continue;
      const s = subjects.find((x) => norm(x.code) === n) ?? subjects.find((x) => norm(x.name) === n) ?? (n.length >= 4 ? subjects.find((x) => norm(x.name).startsWith(n)) : undefined);
      if (s) subjectCols.set(h, s.id);
    }
    if (!subjectCols.size) throw new BadRequestException('No subject columns recognised. Use subject codes (ENG, MAT…) or names as headers.');

    const students = await db.select().from(schema.students).where(eq(schema.students.schoolId, sid));
    const byAdm = new Map(students.map((s) => [norm(s.admNo), s.id]));
    const bySubject = new Map<string, { studentId: string; score: number | null; absent: boolean }[]>();
    const errors: { row: number; error: string }[] = [];
    rows.forEach((r, i) => {
      const sid2 = byAdm.get(norm(r[admCol]));
      if (!sid2) return errors.push({ row: i + 2, error: `Unknown admission number "${cell(r[admCol])}"` });
      for (const [h, subjectId] of subjectCols) {
        const raw = cell(r[h]);
        if (!raw || raw === '-') continue;
        const absent = /^(x|abs|absent)$/i.test(raw);
        const num = parseFloat(raw.replace(',', '.'));
        if (!absent && !Number.isFinite(num)) { errors.push({ row: i + 2, error: `Bad score "${raw}" in ${h}` }); continue; }
        if (!absent && num > exam.outOf) { errors.push({ row: i + 2, error: `${h} score ${num} is above ${exam.outOf}` }); continue; }
        bySubject.set(subjectId, [...(bySubject.get(subjectId) ?? []), { studentId: sid2, score: absent ? null : num, absent }]);
      }
    });
    const summary = [...bySubject.entries()].map(([subjectId, e]) => ({ subject: subjects.find((s) => s.id === subjectId)?.code, entries: e.length }));
    if (dryRun === '1') return { subjects: [...subjectCols.keys()], summary, errors };
    let saved = 0;
    for (const [subjectId, entries] of bySubject) saved += (await this.exams.saveMarks(u, sid, examId, subjectId, entries)).saved;
    return { subjects: [...subjectCols.keys()], saved, summary, errors };
  }

  @Get('templates/:kind')
  async template(@SchoolId() sid: string, @Param('kind') kind: string, @Query('examId') examId: string, @Res() res: Response) {
    let rows: unknown[][];
    if (kind === 'students') {
      rows = [['ADM NO', 'NAME', 'GENDER', 'STREAM', 'PARENT NAME', 'PARENT PHONE', 'KCPE', 'UPI'], ['1001', 'Jane Wanjiku', 'F', 'Form 3 East', 'Mary Wanjiku', '0712345678', '350', '']];
    } else if (kind === 'marks') {
      const exam = examId ? await db.query.exams.findFirst({ where: and(eq(schema.exams.id, examId), eq(schema.exams.schoolId, sid)), with: { class: true } }) : null;
      const subjects = await db.select().from(schema.subjects).where(and(eq(schema.subjects.schoolId, sid), ...(exam ? [eq(schema.subjects.curriculum, exam.class.curriculum)] : [])));
      const sts = exam ? await db.select({ admNo: schema.students.admNo, f: schema.students.firstName, l: schema.students.lastName }).from(schema.students)
        .innerJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
        .where(and(eq(schema.streams.classId, exam.classId), eq(schema.students.status, 'ACTIVE'))) : [];
      rows = [['ADM NO', 'NAME', ...subjects.map((s) => s.code)], ...sts.map((s) => [s.admNo, `${s.f} ${s.l}`])];
    } else throw new NotFoundException();
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), kind);
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="kilelo-${kind}-template.xlsx"`);
    res.send(buf);
  }
}

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

@Module({ imports: [StudentsModule, ExamsModule], controllers: [ImportsController] })
export class ImportsModule {}
