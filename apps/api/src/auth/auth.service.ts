import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserStatus } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { resolvePermissions } from '../common/permissions';
import { BootstrapSuperAdminDto, LoginDto } from './dto';
import { hashToken, newOpaqueToken, passwordMeetsPolicy } from './tokens';

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const PASSWORD_ROUNDS = 12;

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    id: string;
    email: string;
    fullName: string;
    status: UserStatus;
    isSuperAdmin: boolean;
    mustChangePassword: boolean;
    roles: string[];
    permissions: string[];
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  private async loadActor(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!user || user.deletedAt) throw new UnauthorizedException('Account not found.');
    return user;
  }

  private toPublicUser(user: Awaited<ReturnType<AuthService['loadActor']>>) {
    const roles = user.roles.map((r) => r.role.key);
    const permissions = resolvePermissions(user.roles.flatMap((r) => r.role.permissions));
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      status: user.status,
      isSuperAdmin: user.isSuperAdmin,
      mustChangePassword: user.mustChangePassword,
      roles,
      permissions,
    };
  }

  async issueSession(userId: string, meta: { ip?: string; userAgent?: string }): Promise<IssuedSession> {
    const user = await this.loadActor(userId);
    if (user.status !== UserStatus.ACTIVE) throw new ForbiddenException('This account is not active.');

    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email });
    const refreshToken = newOpaqueToken(48);
    const ttlDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + ttlDays * 24 * 3600 * 1000),
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 250) ?? null,
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: Number((process.env.JWT_EXPIRES_IN ?? '900s').replace('s', '')) || 900,
      user: this.toPublicUser(user),
    };
  }

  /** First-run path: the invitation token can be used exactly once, and only while a Super Admin is unclaimed. */
  async bootstrap(dto: BootstrapSuperAdminDto, meta: { ip?: string; userAgent?: string }): Promise<IssuedSession> {
    if (!passwordMeetsPolicy(dto.password)) {
      throw new BadRequestException('Password does not meet the policy.');
    }
    const email = dto.email.trim().toLowerCase();
    const tokenHash = hashToken(dto.token.replace(/\s+/g, ''));

    const invited = await this.prisma.user.findFirst({
      where: { email, setupTokenHash: tokenHash, passwordHash: null },
    });
    if (!invited) throw new UnauthorizedException('This setup link is invalid or has already been used.');
    if (invited.setupTokenExpires && invited.setupTokenExpires < new Date()) {
      throw new UnauthorizedException('This setup link has expired. Ask an administrator to re-issue it.');
    }

    const passwordHash = await bcrypt.hash(dto.password, PASSWORD_ROUNDS);

    await this.prisma.user.update({
      where: { id: invited.id },
      data: {
        passwordHash,
        status: UserStatus.ACTIVE,
        isSuperAdmin: true,
        mustChangePassword: false,
        setupTokenHash: null,
        setupTokenExpires: null,
        fullName: dto.fullName?.trim() || invited.fullName,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: invited.id,
        actorEmail: invited.email,
        action: 'user.super_admin_bootstrapped',
        entityType: 'user',
        entityId: invited.id,
        metadata: { ip: meta.ip ?? null },
      },
    });

    return this.issueSession(invited.id, meta);
  }

  async login(dto: LoginDto, meta: { ip?: string; userAgent?: string }): Promise<IssuedSession> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({ where: { email, deletedAt: null } });

    // Constant-ish work even for unknown accounts, so the response time does not reveal existence.
    const hash = user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalid.inv';
    const ok = await bcrypt.compare(dto.password, hash);

    if (!user) throw new UnauthorizedException('Email or password is incorrect.');
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new ForbiddenException('Too many failed attempts. Try again in a few minutes.');
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw new ForbiddenException(
        user.status === UserStatus.INVITED
          ? 'This account has not been activated yet. Use the invitation link you were sent.'
          : 'This account is not active. Contact your administrator.',
      );
    }
    if (!ok) {
      const failed = user.failedLoginCount + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failed,
          lockedUntil: failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000) : null,
        },
      });
      this.logger.warn(`failed login for ${email} (${failed})`);
      throw new UnauthorizedException('Email or password is incorrect.');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        actorEmail: user.email,
        action: 'user.login',
        entityType: 'user',
        entityId: user.id,
        ip: meta.ip ?? null,
        userAgent: meta.userAgent?.slice(0, 250) ?? null,
      },
    });

    return this.issueSession(user.id, meta);
  }

  async refresh(refreshToken: string, meta: { ip?: string; userAgent?: string }): Promise<IssuedSession> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) {
      throw new UnauthorizedException('Session expired. Sign in again.');
    }
    // Rotate: the presented token dies with this request.
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    return this.issueSession(row.userId, meta);
  }

  async logout(refreshToken: string, userId?: string): Promise<{ ok: true }> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (userId) {
      await this.prisma.auditLog.create({
        data: { actorId: userId, action: 'user.logout', entityType: 'user', entityId: userId },
      });
    }
    return { ok: true };
  }

  async me(userId: string) {
    const user = await this.loadActor(userId);
    return this.toPublicUser(user);
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<{ ok: true }> {
    if (!passwordMeetsPolicy(newPassword)) throw new BadRequestException('Password does not meet the policy.');
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash) throw new UnauthorizedException('No password is set for this account.');
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Current password is incorrect.');

    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, PASSWORD_ROUNDS), mustChangePassword: false },
    });
    // Sign out everywhere else; the caller receives a fresh session from the controller.
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: { actorId: userId, action: 'user.password_changed', entityType: 'user', entityId: userId },
    });
    return { ok: true };
  }

  /** Used by the Super Admin to re-issue an invitation when onboarding a user. */
  static makeInvitation(ttlHours = 48): { token: string; tokenHash: string; expiresAt: Date } {
    const token = newOpaqueToken(32);
    return { token, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000) };
  }

  async conflictIfSuperAdminExists(): Promise<void> {
    const existing = await this.prisma.user.count({ where: { isSuperAdmin: true, passwordHash: { not: null } } });
    if (existing > 0) throw new ConflictException('A Super Admin already exists.');
  }
}
