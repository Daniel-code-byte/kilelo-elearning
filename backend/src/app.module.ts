import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { config } from './common/config';
import { AuthGuard } from './common/auth';
import { AuthModule } from './modules/auth.module';
import { MessagingModule } from './modules/messaging.module';
import { SchoolModule } from './modules/school.module';
import { StudentsModule } from './modules/students.module';
import { AnalyticsModule } from './modules/analytics.module';
import { ExamsModule } from './modules/exams.module';
import { AiModule } from './modules/ai.module';
import { ReportsModule } from './modules/reports.module';
import { AttendanceModule } from './modules/attendance.module';
import { FeesModule } from './modules/fees.module';
import { ElearningModule } from './modules/elearning.module';
import { ImportsModule } from './modules/imports.module';
import { SyncModule } from './modules/sync.module';
import { PortalModule } from './modules/portal.module';
import { PlatformModule } from './modules/platform.module';

@Module({
  imports: [
    JwtModule.register({ global: true, secret: config.jwtSecret, signOptions: { expiresIn: '30d' } }),
    MessagingModule, AuthModule, SchoolModule, StudentsModule, AnalyticsModule, ExamsModule, AiModule, ReportsModule,
    AttendanceModule, FeesModule, ElearningModule, ImportsModule, SyncModule, PortalModule, PlatformModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
