import { BadRequestException, Body, Controller, Get, Module, Param, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'crypto';
import { mkdirSync, writeFileSync } from 'fs';
import { extname, join } from 'path';
import { desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '../db/client';
import { config } from '../common/config';
import { Public, Roles } from '../common/auth';
import { parse, z } from '../common/validate';

/** Kilelo company console — manage subscribing schools. */
@Controller('platform')
@Roles('SUPER_ADMIN')
export class PlatformController {
  @Get('schools')
  async schools() {
    const rows = await db.select({
      s: schema.schools,
      students: sql<number>`(select count(*)::int from ${schema.students} where ${schema.students.schoolId} = ${schema.schools.id} and ${schema.students.status} = 'ACTIVE')`,
      staff: sql<number>`(select count(*)::int from ${schema.users} where ${schema.users.schoolId} = ${schema.schools.id} and ${schema.users.role} in ('ADMIN','PRINCIPAL','TEACHER','BURSAR'))`,
    }).from(schema.schools).orderBy(desc(schema.schools.createdAt));
    return rows.map(({ s, students, staff }) => {
      const { mpesaPasskey, mpesaConsumerKey, mpesaConsumerSecret, ...rest } = s;
      return { ...rest, students, staff };
    });
  }

  @Patch('schools/:id')
  async update(@Param('id') id: string, @Body() b: unknown) {
    const d = parse(z.object({ plan: z.enum(['TRIAL', 'BASIC', 'PRO', 'SUSPENDED']), planExpiresAt: z.string().nullable() }).partial(), b);
    await db.update(schema.schools).set({ ...d, planExpiresAt: d.planExpiresAt ? new Date(d.planExpiresAt) : d.planExpiresAt === null ? null : undefined })
      .where(eq(schema.schools.id, id));
    return { ok: true };
  }

  @Get('stats')
  async stats() {
    const [r] = await db.select({
      schools: sql<number>`(select count(*)::int from ${schema.schools})`,
      students: sql<number>`(select count(*)::int from ${schema.students} where ${schema.students.status} = 'ACTIVE')`,
      payments: sql<number>`(select coalesce(sum(${schema.payments.amount}),0)::float from ${schema.payments} where ${schema.payments.status} = 'CONFIRMED')`,
      messages: sql<number>`(select count(*)::int from ${schema.messages})`,
    }).from(sql`(select 1) as x`);
    return r;
  }
}

const ALLOWED = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.ppt', '.pptx', '.xlsx', '.mp3', '.mp4', '.txt'];

@Controller()
export class MiscController {
  @Public() @Get('health')
  health() { return { ok: true, service: 'kilelo', time: new Date().toISOString() }; }

  /** Upload lesson notes, assignment files, school logos. */
  @Post('uploads')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 50 * 1024 * 1024 } }))
  upload(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file');
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED.includes(ext)) throw new BadRequestException(`File type ${ext} not allowed`);
    mkdirSync(config.uploadDir, { recursive: true });
    const name = `${randomUUID()}${ext}`;
    writeFileSync(join(config.uploadDir, name), file.buffer);
    return { url: `${config.publicUrl}/uploads/${name}`, name: file.originalname, size: file.size };
  }
}

@Module({ controllers: [PlatformController, MiscController] })
export class PlatformModule {}
