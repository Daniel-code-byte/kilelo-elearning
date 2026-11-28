import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '../db/schema';

export type AuthUser = { sub: string; schoolId: string | null; role: Role; name: string };

export const IS_PUBLIC = 'isPublic';
export const ROLES = 'roles';
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Restrict an endpoint to roles. SUPER_ADMIN always passes. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

export const STAFF: Role[] = ['ADMIN', 'PRINCIPAL', 'TEACHER', 'BURSAR'];
export const MANAGERS: Role[] = ['ADMIN', 'PRINCIPAL'];

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/** Returns the caller's school id, failing for platform users without a school. */
export const SchoolId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest();
  const sid = req.user?.schoolId ?? req.headers['x-school-id'];
  if (!sid) throw new ForbiddenException('No school context');
  return sid;
});

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : (req.query?.token as string);
    if (!token) throw new UnauthorizedException('Missing token');
    try {
      req.user = this.jwt.verify<AuthUser>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    const user: AuthUser = req.user;
    // super admins act inside a school via the x-school-id header
    if (user.role === 'SUPER_ADMIN' && req.headers['x-school-id']) user.schoolId = req.headers['x-school-id'];

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (roles?.length && user.role !== 'SUPER_ADMIN' && !roles.includes(user.role)) {
      throw new ForbiddenException('Your role cannot access this');
    }
    return true;
  }
}
