import { BadRequestException, Body, Controller, Get, Injectable, Logger, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import axios from 'axios';
import { and, asc, desc, eq, gte, ilike, inArray, or, sql, SQL } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { config } from '../common/config';
import { AuthUser, CurrentUser, MANAGERS, Public, Roles, SchoolId } from '../common/auth';
import { parse, z } from '../common/validate';
import { normalizePhone } from '../common/phone';
import { assertStudentAccess, receiptNo } from '../common/access';
import { balances, currentTerm } from '../common/finance';
import { MessagingService } from './messaging.module';

const uuid = z.string().uuid();
const FINANCE = [...MANAGERS, 'BURSAR'] as const;
const kes = (n: number) => `KES ${Math.round(n).toLocaleString('en-KE')}`;

@Injectable()
export class FeesService {
  private log = new Logger('Fees');
  constructor(private msg: MessagingService) {}

  /** Record a confirmed payment and SMS the guardian a receipt. */
  async recordPayment(schoolId: string, p: {
    studentId: string | null; amount: number; method: 'MPESA' | 'CASH' | 'BANK' | 'CHEQUE'; reference?: string | null; phone?: string | null;
    payerName?: string | null; accountRef?: string | null; raw?: unknown; receivedById?: string;
  }) {
    if (p.reference) {
      const dup = await db.query.payments.findFirst({ where: eq(schema.payments.reference, p.reference) });
      if (dup) return dup; // M-Pesa can retry callbacks
    }
    const [row] = await db.insert(schema.payments).values({
      schoolId, studentId: p.studentId, amount: p.amount, method: p.method, reference: p.reference ?? undefined, phone: p.phone ? normalizePhone(p.phone) : undefined,
      payerName: p.payerName ?? undefined, accountRef: p.accountRef ?? undefined, raw: p.raw as any, receivedById: p.receivedById,
      status: p.studentId ? 'CONFIRMED' : 'UNMATCHED', receiptNo: receiptNo(),
    }).returning();
    if (row.studentId) await this.notifyReceipt(schoolId, row);
    return row;
  }

  async notifyReceipt(schoolId: string, p: typeof schema.payments.$inferSelect) {
    if (!p.studentId) return;
    const st = await db.query.students.findFirst({ where: eq(schema.students.id, p.studentId) });
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, schoolId) });
    const bal = (await balances(schoolId, [p.studentId])).get(p.studentId)?.balance ?? 0;
    const phones = await this.msg.guardianPhones(p.studentId);
    if (p.phone) phones.push(p.phone);
    await this.msg.send(schoolId, 'SMS', phones,
      `${school?.name}: Received ${kes(p.amount)} for ${st?.firstName} ${st?.lastName} (${st?.admNo}). Ref ${p.reference ?? p.receiptNo}. Balance ${kes(bal)}. Thank you.`);
  }

  /** Match an M-Pesa account reference (admission number, with or without spaces/prefix) to a student. */
  async matchStudent(schoolId: string, accountRef: string) {
    const ref = accountRef.trim().toUpperCase().replace(/\s+/g, '');
    const candidates = [ref, ref.replace(/^ADM/, ''), ref.replace(/^0+/, '')].filter(Boolean);
    const rows = await db.select().from(schema.students).where(and(eq(schema.students.schoolId, schoolId), inArray(sql`upper(replace(${schema.students.admNo}, ' ', ''))`, candidates)));
    return rows[0] ?? null;
  }

  // ───── Daraja ─────
  private creds(school: typeof schema.schools.$inferSelect) {
    return {
      shortcode: school.mpesaShortcode || config.mpesa.shortcode,
      passkey: school.mpesaPasskey || config.mpesa.passkey,
      key: school.mpesaConsumerKey || config.mpesa.consumerKey,
      secret: school.mpesaConsumerSecret || config.mpesa.consumerSecret,
      base: config.mpesa.env === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke',
    };
  }

  private async token(c: ReturnType<FeesService['creds']>) {
    const r = await axios.get(`${c.base}/oauth/v1/generate?grant_type=client_credentials`, {
      headers: { Authorization: 'Basic ' + Buffer.from(`${c.key}:${c.secret}`).toString('base64') }, timeout: 15000,
    });
    return r.data.access_token as string;
  }

  async stkPush(schoolId: string, studentId: string, phoneIn: string, amount: number) {
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, schoolId) });
    const st = await db.query.students.findFirst({ where: eq(schema.students.id, studentId) });
    if (!school || !st || st.schoolId !== schoolId) throw new NotFoundException('Student not found');
    const phone = normalizePhone(phoneIn);
    if (!/^254(7|1)\d{8}$/.test(phone)) throw new BadRequestException('Enter a valid Safaricom number');
    const c = this.creds(school);

    if (!c.key || !c.passkey || !c.shortcode) {
      if (!config.mpesa.simulate) throw new BadRequestException('M-Pesa is not configured for this school');
      // demo mode — confirm instantly so the whole flow can be tested without Daraja keys
      const checkoutRequestId = `SIM-${Date.now()}`;
      await db.insert(schema.stkRequests).values({ schoolId, studentId, phone, amount, checkoutRequestId, status: 'SUCCESS', resultDesc: 'Simulated' });
      const payment = await this.recordPayment(schoolId, { studentId, amount, method: 'MPESA', reference: checkoutRequestId, phone, accountRef: st.admNo });
      return { checkoutRequestId, simulated: true, payment };
    }

    const ts = new Date(Date.now() + 3 * 3600e3).toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
    const password = Buffer.from(`${c.shortcode}${c.passkey}${ts}`).toString('base64');
    const token = await this.token(c);
    const r = await axios.post(`${c.base}/mpesa/stkpush/v1/processrequest`, {
      BusinessShortCode: c.shortcode, Password: password, Timestamp: ts, TransactionType: 'CustomerPayBillOnline',
      Amount: Math.round(amount), PartyA: phone, PartyB: c.shortcode, PhoneNumber: phone,
      CallBackURL: `${config.publicUrl}/api/mpesa/stk-callback`, AccountReference: st.admNo.slice(0, 12), TransactionDesc: 'School fees',
    }, { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 });
    if (r.data.ResponseCode !== '0') throw new BadRequestException(r.data.ResponseDescription ?? 'STK push failed');
    await db.insert(schema.stkRequests).values({ schoolId, studentId, phone, amount, checkoutRequestId: r.data.CheckoutRequestID });
    return { checkoutRequestId: r.data.CheckoutRequestID, message: r.data.CustomerMessage };
  }

  async stkCallback(body: any) {
    const cb = body?.Body?.stkCallback;
    if (!cb?.CheckoutRequestID) return;
    const req = await db.query.stkRequests.findFirst({ where: eq(schema.stkRequests.checkoutRequestId, cb.CheckoutRequestID) });
    if (!req || req.status !== 'PENDING') return;
    if (cb.ResultCode !== 0) {
      await db.update(schema.stkRequests).set({ status: 'FAILED', resultDesc: cb.ResultDesc }).where(eq(schema.stkRequests.id, req.id));
      return;
    }
    const items: { Name: string; Value: any }[] = cb.CallbackMetadata?.Item ?? [];
    const val = (n: string) => items.find((i) => i.Name === n)?.Value;
    await db.update(schema.stkRequests).set({ status: 'SUCCESS', resultDesc: cb.ResultDesc }).where(eq(schema.stkRequests.id, req.id));
    await this.recordPayment(req.schoolId, {
      studentId: req.studentId, amount: Number(val('Amount') ?? req.amount), method: 'MPESA', reference: String(val('MpesaReceiptNumber') ?? req.checkoutRequestId),
      phone: String(val('PhoneNumber') ?? req.phone), raw: body,
    });
  }

  /** C2B (Paybill) confirmation: parent pays to paybill with admission number as account number. */
  async c2bConfirmation(body: any) {
    const shortcode = String(body?.BusinessShortCode ?? '');
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.mpesaShortcode, shortcode) })
      ?? (config.mpesa.shortcode === shortcode ? await db.query.schools.findFirst() : undefined);
    if (!school) { this.log.warn(`C2B for unknown shortcode ${shortcode}`); return; }
    const st = await this.matchStudent(school.id, String(body.BillRefNumber ?? ''));
    await this.recordPayment(school.id, {
      studentId: st?.id ?? null, amount: Number(body.TransAmount), method: 'MPESA', reference: String(body.TransID),
      phone: String(body.MSISDN ?? ''), payerName: [body.FirstName, body.MiddleName, body.LastName].filter(Boolean).join(' '),
      accountRef: String(body.BillRefNumber ?? ''), raw: body,
    });
  }

  async registerC2b(schoolId: string) {
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, schoolId) });
    if (!school) throw new NotFoundException();
    const c = this.creds(school);
    if (!c.key) throw new BadRequestException('Add Daraja consumer key/secret in school settings first');
    const token = await this.token(c);
    const r = await axios.post(`${c.base}/mpesa/c2b/v1/registerurl`, {
      ShortCode: c.shortcode, ResponseType: 'Completed',
      ConfirmationURL: `${config.publicUrl}/api/mpesa/c2b/confirmation`, ValidationURL: `${config.publicUrl}/api/mpesa/c2b/validation`,
    }, { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 });
    return r.data;
  }

  /** Bill every active student in a class according to the fee structure. Safe to re-run. */
  async invoiceStructure(schoolId: string, structureId: string) {
    const fs = await db.query.feeStructures.findFirst({ where: and(eq(schema.feeStructures.id, structureId), eq(schema.feeStructures.schoolId, schoolId)) });
    if (!fs) throw new NotFoundException('Fee structure not found');
    const term = await db.query.terms.findFirst({ where: eq(schema.terms.id, fs.termId) });
    const sts = await db.select({ id: schema.students.id }).from(schema.students)
      .innerJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
      .where(and(eq(schema.students.schoolId, schoolId), eq(schema.students.status, 'ACTIVE'), eq(schema.streams.classId, fs.classId)));
    const description = `Term ${term?.number} ${term?.year} fees`;
    let created = 0;
    for (const s of sts) {
      const r = await db.insert(schema.invoices).values({ schoolId, studentId: s.id, termId: fs.termId, amount: fs.total, description })
        .onConflictDoUpdate({ target: [schema.invoices.studentId, schema.invoices.termId, schema.invoices.description], set: { amount: fs.total } })
        .returning();
      created += r.length;
    }
    return { invoiced: created, amount: fs.total };
  }
}

@Controller('fees')
export class FeesController {
  constructor(private svc: FeesService, private msg: MessagingService) {}

  @Get('structures') @Roles(...FINANCE)
  structures(@SchoolId() sid: string, @Query('termId') termId?: string) {
    return db.select({ fs: schema.feeStructures, className: schema.classes.name }).from(schema.feeStructures)
      .innerJoin(schema.classes, eq(schema.classes.id, schema.feeStructures.classId))
      .where(termId ? and(eq(schema.feeStructures.schoolId, sid), eq(schema.feeStructures.termId, termId)) : eq(schema.feeStructures.schoolId, sid))
      .then((rows) => rows.map((r) => ({ ...r.fs, className: r.className })));
  }

  @Post('structures') @Roles(...FINANCE)
  async saveStructure(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ termId: uuid.optional(), classId: uuid, items: z.array(z.object({ name: z.string().min(1), amount: z.number().min(0) })).min(1) }), b);
    const termId = d.termId ?? (await currentTerm(sid))?.id;
    if (!termId) throw new BadRequestException('No current term');
    const total = d.items.reduce((s, i) => s + i.amount, 0);
    const [row] = await db.insert(schema.feeStructures).values({ schoolId: sid, termId, classId: d.classId, items: d.items, total })
      .onConflictDoUpdate({ target: [schema.feeStructures.termId, schema.feeStructures.classId], set: { items: d.items, total } }).returning();
    return row;
  }

  @Post('structures/:id/invoice') @Roles(...FINANCE)
  invoice(@SchoolId() sid: string, @Param('id') id: string) { return this.svc.invoiceStructure(sid, id); }

  @Post('invoices') @Roles(...FINANCE)
  async addInvoice(@SchoolId() sid: string, @Body() b: unknown) {
    const d = parse(z.object({ studentIds: z.array(uuid).min(1), amount: z.number(), description: z.string().min(2) }), b);
    const term = await currentTerm(sid);
    const rows = await db.insert(schema.invoices).values(d.studentIds.map((studentId) => ({ schoolId: sid, studentId, termId: term?.id, amount: d.amount, description: d.description })))
      .onConflictDoNothing().returning();
    return { created: rows.length };
  }

  @Get('payments') @Roles(...FINANCE)
  async payments(@SchoolId() sid: string, @Query('status') status?: string, @Query('q') q?: string, @Query('limit') limit = '200') {
    const conds: SQL[] = [eq(schema.payments.schoolId, sid)];
    if (status) conds.push(eq(schema.payments.status, status as any));
    if (q) conds.push(or(ilike(schema.payments.reference, `%${q}%`), ilike(schema.payments.accountRef, `%${q}%`), ilike(schema.students.admNo, `%${q}%`), ilike(schema.payments.receiptNo, `%${q}%`))!);
    const rows = await db.select({ p: schema.payments, admNo: schema.students.admNo, name: sql<string>`${schema.students.firstName} || ' ' || ${schema.students.lastName}` })
      .from(schema.payments).leftJoin(schema.students, eq(schema.students.id, schema.payments.studentId))
      .where(and(...conds)).orderBy(desc(schema.payments.createdAt)).limit(Math.min(Number(limit) || 200, 1000));
    return rows.map((r) => ({ ...r.p, raw: undefined, admNo: r.admNo, studentName: r.name }));
  }

  @Post('payments') @Roles(...FINANCE)
  async addPayment(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({
      studentId: uuid, amount: z.number().positive(), method: z.enum(['CASH', 'BANK', 'CHEQUE', 'MPESA']), reference: z.string().optional(), payerName: z.string().optional(), phone: z.string().optional(),
    }), b);
    const st = await db.query.students.findFirst({ where: and(eq(schema.students.id, d.studentId), eq(schema.students.schoolId, sid)) });
    if (!st) throw new NotFoundException('Student not found');
    if (d.reference) {
      const dup = await db.query.payments.findFirst({ where: eq(schema.payments.reference, d.reference) });
      if (dup) throw new BadRequestException('A payment with this reference already exists');
    }
    return this.svc.recordPayment(sid, { ...d, receivedById: u.sub });
  }

  /** Assign an unmatched M-Pesa payment (wrong account number) to the right student. */
  @Post('payments/:id/assign') @Roles(...FINANCE)
  async assign(@SchoolId() sid: string, @Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ studentId: uuid }), b);
    const p = await db.query.payments.findFirst({ where: and(eq(schema.payments.id, id), eq(schema.payments.schoolId, sid)) });
    if (!p) throw new NotFoundException('Payment not found');
    const st = await db.query.students.findFirst({ where: and(eq(schema.students.id, d.studentId), eq(schema.students.schoolId, sid)) });
    if (!st) throw new NotFoundException('Student not found');
    const [row] = await db.update(schema.payments).set({ studentId: st.id, status: 'CONFIRMED' }).where(eq(schema.payments.id, id)).returning();
    await this.svc.notifyReceipt(sid, row);
    return row;
  }

  @Post('payments/:id/reverse') @Roles(...MANAGERS)
  async reverse(@SchoolId() sid: string, @Param('id') id: string) {
    await db.update(schema.payments).set({ status: 'REVERSED' }).where(and(eq(schema.payments.id, id), eq(schema.payments.schoolId, sid)));
    return { ok: true };
  }

  @Get('balances') @Roles(...FINANCE)
  async balances(@SchoolId() sid: string, @Query('classId') classId?: string, @Query('streamId') streamId?: string, @Query('min') min = '0') {
    const conds: SQL[] = [eq(schema.students.schoolId, sid), eq(schema.students.status, 'ACTIVE')];
    if (classId) conds.push(eq(schema.streams.classId, classId));
    if (streamId) conds.push(eq(schema.students.streamId, streamId));
    const rows = await db.select({ s: schema.students, stream: schema.streams.name, className: schema.classes.name })
      .from(schema.students).leftJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
      .leftJoin(schema.classes, eq(schema.classes.id, schema.streams.classId))
      .where(and(...conds)).orderBy(asc(schema.students.admNo));
    const bal = await balances(sid, rows.map((r) => r.s.id));
    return rows.map((r) => ({
      studentId: r.s.id, admNo: r.s.admNo, name: `${r.s.firstName} ${r.s.lastName}`, className: r.className, stream: r.stream,
      ...(bal.get(r.s.id) ?? { billed: 0, paid: 0, balance: 0 }),
    })).filter((r) => r.balance >= Number(min));
  }

  /** Student fee view — parents & students may see their own. */
  @Get('student/:id')
  async student(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    const st = await assertStudentAccess(u, id);
    const inv = await db.select().from(schema.invoices).where(eq(schema.invoices.studentId, id)).orderBy(desc(schema.invoices.createdAt));
    const pay = await db.select().from(schema.payments).where(and(eq(schema.payments.studentId, id), eq(schema.payments.status, 'CONFIRMED'))).orderBy(desc(schema.payments.createdAt));
    const bal = (await balances(st.schoolId, [id])).get(id) ?? { billed: 0, paid: 0, balance: 0 };
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, st.schoolId) });
    return { ...bal, invoices: inv, payments: pay.map((p) => ({ ...p, raw: undefined })), paybill: school?.mpesaShortcode ?? config.mpesa.shortcode, account: st.admNo };
  }

  /** Parents trigger STK push from the app. */
  @Post('mpesa/stk')
  async stk(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({ studentId: uuid, phone: z.string(), amount: z.number().min(1).max(500000) }), b);
    const st = await assertStudentAccess(u, d.studentId);
    return this.svc.stkPush(st.schoolId, d.studentId, d.phone, d.amount);
  }

  @Get('mpesa/stk/:checkoutId')
  async stkStatus(@CurrentUser() u: AuthUser, @Param('checkoutId') checkoutId: string) {
    const r = await db.query.stkRequests.findFirst({ where: eq(schema.stkRequests.checkoutRequestId, checkoutId) });
    if (!r) throw new NotFoundException();
    await assertStudentAccess(u, r.studentId);
    return { status: r.status, resultDesc: r.resultDesc };
  }

  @Post('mpesa/register-c2b') @Roles(...MANAGERS)
  register(@SchoolId() sid: string) { return this.svc.registerC2b(sid); }

  /** SMS reminders to guardians with balances above a threshold. */
  @Post('reminders') @Roles(...FINANCE)
  async reminders(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({ classId: uuid.optional(), minBalance: z.number().default(1), channel: z.enum(['SMS', 'WHATSAPP']).default('SMS') }), b ?? {});
    const list = await this.balances(sid, d.classId, undefined, String(d.minBalance));
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, sid) });
    const paybill = school?.mpesaShortcode ?? config.mpesa.shortcode;
    let sent = 0;
    for (const s of list) {
      const phones = await this.msg.guardianPhones(s.studentId);
      if (!phones.length) continue;
      const body = `${school?.name}: Fee balance for ${s.name} (${s.admNo}) is ${kes(s.balance)}.` +
        (paybill ? ` Pay via M-Pesa Paybill ${paybill}, Account ${s.admNo}.` : '') + ' Thank you.';
      sent += (await this.msg.send(sid, d.channel, phones, body, u.sub)).sent;
    }
    return { students: list.length, sent };
  }

  @Get('summary') @Roles(...FINANCE)
  async summary(@SchoolId() sid: string) {
    const since = new Date(Date.now() - 30 * 864e5);
    const byMethod = await db.select({ method: schema.payments.method, total: sql<number>`sum(${schema.payments.amount})::float`, count: sql<number>`count(*)::int` })
      .from(schema.payments).where(and(eq(schema.payments.schoolId, sid), eq(schema.payments.status, 'CONFIRMED'), gte(schema.payments.createdAt, since)))
      .groupBy(schema.payments.method);
    const [{ unmatched }] = await db.select({ unmatched: sql<number>`count(*)::int` }).from(schema.payments)
      .where(and(eq(schema.payments.schoolId, sid), eq(schema.payments.status, 'UNMATCHED')));
    const bal = await balances(sid);
    let billed = 0, paid = 0;
    bal.forEach((b) => { billed += b.billed; paid += b.paid; });
    return { billed, paid, outstanding: billed - paid, last30: byMethod, unmatched };
  }
}

/** Safaricom callbacks — public, no auth. */
@Controller('mpesa')
export class MpesaCallbackController {
  constructor(private svc: FeesService) {}

  @Public() @Post('stk-callback')
  async stk(@Body() b: any) { await this.svc.stkCallback(b); return { ResultCode: 0, ResultDesc: 'Accepted' }; }

  @Public() @Post('c2b/validation')
  validation() { return { ResultCode: 0, ResultDesc: 'Accepted' }; }

  @Public() @Post('c2b/confirmation')
  async confirmation(@Body() b: any) { await this.svc.c2bConfirmation(b); return { ResultCode: 0, ResultDesc: 'Accepted' }; }
}

@Module({ providers: [FeesService], controllers: [FeesController, MpesaCallbackController], exports: [FeesService] })
export class FeesModule {}

