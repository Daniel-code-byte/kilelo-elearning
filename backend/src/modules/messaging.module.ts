import { Body, Controller, Get, Global, Injectable, Logger, Module, Param, Post, Query } from '@nestjs/common';
import axios from 'axios';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { config } from '../common/config';
import { AuthUser, CurrentUser, MANAGERS, Roles, SchoolId } from '../common/auth';
import { parse, z } from '../common/validate';
import { normalizePhone } from '../common/phone';

type Channel = 'SMS' | 'WHATSAPP';

@Injectable()
export class MessagingService {
  private log = new Logger('Messaging');

  /** Send one message per recipient and log every attempt. Works in simulate mode with no API keys. */
  async send(schoolId: string, channel: Channel, recipients: string[], body: string, sentById?: string) {
    const school = await db.query.schools.findFirst({ where: eq(schema.schools.id, schoolId) });
    const to = [...new Set(recipients.map(normalizePhone).filter((p) => p.length >= 12))];
    const results: { to: string; status: string; error?: string }[] = [];

    for (const phone of to) {
      let status = 'SENT';
      let providerRef: string | undefined;
      let error: string | undefined;
      try {
        if (channel === 'SMS') providerRef = await this.sms(phone, body, school?.smsSenderId ?? config.sms.senderId);
        else providerRef = await this.whatsapp(phone, body);
        if (providerRef === 'SIMULATED') status = 'SIMULATED';
      } catch (e: any) {
        status = 'FAILED';
        error = e?.response?.data ? JSON.stringify(e.response.data).slice(0, 500) : String(e?.message ?? e);
        this.log.warn(`${channel} to ${phone} failed: ${error}`);
      }
      await db.insert(schema.messages).values({ schoolId, channel, to: phone, body, status, providerRef, error, sentById });
      results.push({ to: phone, status, error });
    }
    return { total: to.length, sent: results.filter((r) => r.status !== 'FAILED').length, results };
  }

  private async sms(to: string, message: string, from?: string | null) {
    if (!config.sms.apiKey) return 'SIMULATED';
    const host = config.sms.username === 'sandbox' ? 'api.sandbox.africastalking.com' : 'api.africastalking.com';
    const form = new URLSearchParams({ username: config.sms.username, to: `+${to}`, message });
    if (from) form.set('from', from);
    const r = await axios.post(`https://${host}/version1/messaging`, form.toString(), {
      headers: { apiKey: config.sms.apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 15000,
    });
    const rec = r.data?.SMSMessageData?.Recipients?.[0];
    if (rec && rec.statusCode > 102) throw new Error(rec.status);
    return rec?.messageId ?? 'OK';
  }

  private async whatsapp(to: string, body: string) {
    if (!config.whatsapp.token) return 'SIMULATED';
    const r = await axios.post(
      `https://graph.facebook.com/v19.0/${config.whatsapp.phoneNumberId}/messages`,
      { messaging_product: 'whatsapp', to, type: 'text', text: { body } },
      { headers: { Authorization: `Bearer ${config.whatsapp.token}` }, timeout: 15000 },
    );
    return r.data?.messages?.[0]?.id ?? 'OK';
  }

  /** Guardian phones for an audience. */
  async audiencePhones(schoolId: string, a: Audience): Promise<string[]> {
    if (a.type === 'CUSTOM') return a.phones ?? [];
    if (a.type === 'STAFF') {
      const staff = await db.select({ phone: schema.users.phone }).from(schema.users)
        .where(and(eq(schema.users.schoolId, schoolId), inArray(schema.users.role, ['ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR'])));
      return staff.map((s) => s.phone ?? '').filter(Boolean);
    }
    const conds = [eq(schema.students.schoolId, schoolId), eq(schema.students.status, 'ACTIVE')];
    if (a.type === 'STREAM' && a.streamId) conds.push(eq(schema.students.streamId, a.streamId));
    if (a.type === 'CLASS' && a.classId) conds.push(eq(schema.streams.classId, a.classId));
    const rows = await db.select({ phone: schema.guardians.phone })
      .from(schema.students)
      .leftJoin(schema.streams, eq(schema.streams.id, schema.students.streamId))
      .innerJoin(schema.studentGuardians, eq(schema.studentGuardians.studentId, schema.students.id))
      .innerJoin(schema.guardians, eq(schema.guardians.id, schema.studentGuardians.guardianId))
      .where(and(...conds));
    return rows.map((r) => r.phone);
  }

  /** Phones of every guardian linked to one student. */
  async guardianPhones(studentId: string) {
    const rows = await db.select({ phone: schema.guardians.phone }).from(schema.studentGuardians)
      .innerJoin(schema.guardians, eq(schema.guardians.id, schema.studentGuardians.guardianId))
      .where(eq(schema.studentGuardians.studentId, studentId));
    return rows.map((r) => r.phone);
  }
}

const AudienceSchema = z.object({
  type: z.enum(['ALL_PARENTS', 'CLASS', 'STREAM', 'STAFF', 'CUSTOM']),
  classId: z.string().uuid().optional(),
  streamId: z.string().uuid().optional(),
  phones: z.array(z.string()).optional(),
});
type Audience = z.infer<typeof AudienceSchema>;

@Controller('messages')
@Roles(...MANAGERS, 'BURSAR')
export class MessagingController {
  constructor(private msg: MessagingService) {}

  @Get()
  list(@SchoolId() sid: string, @Query('limit') limit = '100') {
    return db.select().from(schema.messages).where(eq(schema.messages.schoolId, sid))
      .orderBy(desc(schema.messages.createdAt)).limit(Math.min(Number(limit) || 100, 500));
  }

  @Post()
  async send(@SchoolId() sid: string, @CurrentUser() u: AuthUser, @Body() b: unknown) {
    const d = parse(z.object({ channel: z.enum(['SMS', 'WHATSAPP']).default('SMS'), audience: AudienceSchema, body: z.string().min(2).max(918) }), b);
    const phones = await this.msg.audiencePhones(sid, d.audience);
    return this.msg.send(sid, d.channel, phones, d.body, u.sub);
  }

  @Post('preview-audience')
  async preview(@SchoolId() sid: string, @Body() b: unknown) {
    const a = parse(AudienceSchema, b);
    const phones = [...new Set((await this.msg.audiencePhones(sid, a)).map(normalizePhone))];
    return { count: phones.length };
  }
}

@Global()
@Module({ providers: [MessagingService], controllers: [MessagingController], exports: [MessagingService] })
export class MessagingModule {}
