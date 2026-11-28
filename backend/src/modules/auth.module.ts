import { BadRequestException, Body, Controller, Get, Injectable, Module, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { and, eq, or } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { AuthUser, CurrentUser, Public } from '../common/auth';
import { parse, z } from '../common/validate';
import { normalizePhone } from '../common/phone';
import { SetupService } from './setup.service';

const RegisterSchool = z.object({
  schoolName: z.string().min(3),
  code: z.string().regex(/^[a-z0-9-]{3,30}$/i).optional(),
  county: z.string().optional(),
  level: z.enum(['PRIMARY', 'JUNIOR', 'SECONDARY', 'MIXED']).default('SECONDARY'),
  phone: z.string().optional(),
  adminName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  streams: z.array(z.string()).optional(),
});

const Login = z.object({
  identifier: z.string().min(2), // email, phone, username or admission number
  password: z.string().min(4),
  schoolCode: z.string().optional(),
});

@Injectable()
export class AuthService {
  constructor(private jwt: JwtService, private setup: SetupService) {}

  sign(u: { id: string; schoolId: string | null; role: AuthUser['role']; name: string }) {
    const payload: AuthUser = { sub: u.id, schoolId: u.schoolId, role: u.role, name: u.name };
    return this.jwt.sign(payload);
  }

  async registerSchool(body: unknown) {
    const d = parse(RegisterSchool, body);
    const exists = await db.query.users.findFirst({ where: eq(schema.users.email, d.email.toLowerCase()) });
    if (exists) throw new BadRequestException('Email already registered');

    const code = (d.code ?? d.schoolName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24)).toLowerCase();
    const taken = await db.query.schools.findFirst({ where: eq(schema.schools.code, code) });
    if (taken) throw new BadRequestException(`School code "${code}" is taken — choose another`);

    const trialEnds = new Date(Date.now() + 30 * 864e5);
    const [school] = await db.insert(schema.schools).values({
      name: d.schoolName, code, county: d.county, level: d.level, phone: d.phone, email: d.email, planExpiresAt: trialEnds,
    }).returning();
    await this.setup.bootstrapSchool(school.id, d.level, d.streams?.length ? d.streams : undefined);

    const [admin] = await db.insert(schema.users).values({
      schoolId: school.id, name: d.adminName, email: d.email.toLowerCase(), phone: normalizePhone(d.phone),
      passwordHash: await bcrypt.hash(d.password, 10), role: 'ADMIN',
    }).returning();
    return { token: this.sign(admin), user: this.public(admin), school };
  }

  async login(body: unknown) {
    const d = parse(Login, body);
    const id = d.identifier.trim();
    let school: typeof schema.schools.$inferSelect | undefined;
    if (d.schoolCode) {
      school = await db.query.schools.findFirst({ where: eq(schema.schools.code, d.schoolCode.toLowerCase()) });
      if (!school) throw new UnauthorizedException('Unknown school code');
    }

    let candidates: (typeof schema.users.$inferSelect)[] = [];
    if (id.includes('@')) {
      candidates = await db.select().from(schema.users).where(eq(schema.users.email, id.toLowerCase()));
    } else {
      const phone = normalizePhone(id);
      const where = school
        ? and(eq(schema.users.schoolId, school.id), or(eq(schema.users.phone, phone), eq(schema.users.username, id)))
        : or(eq(schema.users.phone, phone), eq(schema.users.username, id));
      candidates = await db.select().from(schema.users).where(where);
      // students log in with admission number + school code
      if (!candidates.length && school) {
        const st = await db.query.students.findFirst({
          where: and(eq(schema.students.schoolId, school.id), eq(schema.students.admNo, id)),
        });
        if (st?.userId) candidates = await db.select().from(schema.users).where(eq(schema.users.id, st.userId));
      }
    }

    for (const u of candidates) {
      if (u.active && (await bcrypt.compare(d.password, u.passwordHash))) {
        await db.update(schema.users).set({ lastLoginAt: new Date() }).where(eq(schema.users.id, u.id));
        const sch = u.schoolId ? await db.query.schools.findFirst({ where: eq(schema.schools.id, u.schoolId) }) : null;
        return { token: this.sign(u), user: this.public(u), school: sch };
      }
    }
    throw new UnauthorizedException('Wrong login details');
  }

  async me(user: AuthUser) {
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, user.sub) });
    if (!u) throw new UnauthorizedException();
    const school = u.schoolId ? await db.query.schools.findFirst({ where: eq(schema.schools.id, u.schoolId) }) : null;
    const student = u.role === 'STUDENT' ? await db.query.students.findFirst({ where: eq(schema.students.userId, u.id) }) : null;
    return { user: this.public(u), school: school && this.publicSchool(school), student };
  }

  async changePassword(user: AuthUser, body: unknown) {
    const d = parse(z.object({ current: z.string(), next: z.string().min(6) }), body);
    const u = await db.query.users.findFirst({ where: eq(schema.users.id, user.sub) });
    if (!u || !(await bcrypt.compare(d.current, u.passwordHash))) throw new BadRequestException('Current password is wrong');
    await db.update(schema.users).set({ passwordHash: await bcrypt.hash(d.next, 10) }).where(eq(schema.users.id, u.id));
    return { ok: true };
  }

  public(u: typeof schema.users.$inferSelect) {
    const { passwordHash, ...rest } = u;
    return rest;
  }

  publicSchool(s: typeof schema.schools.$inferSelect) {
    const { mpesaPasskey, mpesaConsumerKey, mpesaConsumerSecret, ...rest } = s;
    return { ...rest, mpesaConfigured: !!(mpesaPasskey && mpesaConsumerKey && mpesaConsumerSecret) };
  }
}

@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService) {}

  @Public() @Post('register-school')
  register(@Body() b: unknown) { return this.auth.registerSchool(b); }

  @Public() @Post('login')
  login(@Body() b: unknown) { return this.auth.login(b); }

  @Get('me')
  me(@CurrentUser() u: AuthUser) { return this.auth.me(u); }

  @Post('change-password')
  change(@CurrentUser() u: AuthUser, @Body() b: unknown) { return this.auth.changePassword(u, b); }
}

@Module({ providers: [AuthService, SetupService], controllers: [AuthController], exports: [AuthService, SetupService] })
export class AuthModule {}
