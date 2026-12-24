import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { AuthenticatedActor } from '../common/decorators';
import { InviteUserDto } from './dto';

const INVITE_TTL_HOURS = 48;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService) {}

  async list(query: { q?: string; status?: UserStatus; page?: string; deleted?: string }) {
    const page = Math.max(1, Number(query.page ?? 1));
    const perPage = 20;
    const showDeleted = query.deleted === '1' || query.deleted === 'true';
    const where = {
      deletedAt: showDeleted ? { not: null } : null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' as const } },
              { fullName: { contains: query.q, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, rows] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        include: { roles: { include: { role: true } } },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);

    return {
      total,
      page,
      perPage,
      rows: rows.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        status: u.status,
        isSuperAdmin: u.isSuperAdmin,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        deletedAt: u.deletedAt,
        roles: u.roles.map((r) => ({ key: r.role.key, name: r.role.name })),
      })),
    };
  }

  async roles() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: { include: { permission: true } } },
      orderBy: { key: 'asc' },
    });
    return roles.map((r) => ({
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      permissions: r.permissions.map((p) => p.permission.key).sort(),
    }));
  }

  async invite(dto: InviteUserDto, actor: AuthenticatedActor) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing && !existing.deletedAt) throw new ConflictException('A user with that email already exists.');

    const roles = await this.prisma.role.findMany({ where: { key: { in: dto.roles } } });
    if (roles.length !== dto.roles.length) {
      throw new BadRequestException('One or more roles do not exist.');
    }
    if (roles.some((r) => r.key === 'SUPER_ADMIN') && !actor.isSuperAdmin) {
      throw new ForbiddenException('Only a Super Admin can create another Super Admin.');
    }

    const invitation = AuthService.makeInvitation(INVITE_TTL_HOURS);

    if (existing && existing.deletedAt) {
      // The email already belongs to a removed account: bring that same account back with a fresh
      // invitation instead of creating a second record for the same person.
      const restored = await this.prisma.$transaction(async (tx) => {
        await tx.userRole.deleteMany({ where: { userId: existing.id } });
        await tx.user.update({
          where: { id: existing.id },
          data: {
            deletedAt: null,
            status: UserStatus.INVITED,
            mustChangePassword: true,
            fullName: dto.fullName.trim(),
            phone: dto.phone?.trim() || null,
            passwordHash: null,
            failedLoginCount: 0,
            lockedUntil: null,
            setupTokenHash: invitation.tokenHash,
            setupTokenExpires: invitation.expiresAt,
            roles: { create: roles.map((r) => ({ roleId: r.id })) },
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            actorEmail: actor.email,
            action: 'user.restored_on_invite',
            entityType: 'user',
            entityId: existing.id,
            metadata: { roles: dto.roles },
          },
        });
        return existing.id;
      });

      return {
        id: restored,
        email,
        status: UserStatus.INVITED,
        restored: true,
        activation: {
          token: invitation.token,
          expiresAt: invitation.expiresAt,
          endpoint: 'POST /auth/bootstrap',
          note: 'This email belonged to a removed account — that same account was restored. The token works once.',
        },
      };
    }

    const user = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        phone: dto.phone?.trim() || null,
        status: UserStatus.INVITED,
        mustChangePassword: true,
        setupTokenHash: invitation.tokenHash,
        setupTokenExpires: invitation.expiresAt,
        organizationId: actor.organizationId ?? null,
        roles: { create: roles.map((r) => ({ roleId: r.id })) },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user.invited',
        entityType: 'user',
        entityId: user.id,
        metadata: { roles: dto.roles },
      },
    });

    // The token is returned once, to the administrator who created the account.
    // It is never stored in plain text and cannot be retrieved again.
    return {
      id: user.id,
      email: user.email,
      status: user.status,
      activation: {
        token: invitation.token,
        expiresAt: invitation.expiresAt,
        endpoint: 'POST /auth/bootstrap',
        note: 'Share this activation token with the user through a secure channel. It works once.',
      },
    };
  }

  async setStatus(userId: string, status: UserStatus, actor: AuthenticatedActor) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found.');
    if (user.isSuperAdmin && status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('The Super Admin account cannot be suspended or deactivated.');
    }
    if (user.id === actor.id && status !== UserStatus.ACTIVE) {
      throw new ForbiddenException('You cannot deactivate your own account.');
    }

    const updated = await this.prisma.user.update({ where: { id: userId }, data: { status } });
    if (status !== UserStatus.ACTIVE) {
      await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user.status_changed',
        entityType: 'user',
        entityId: userId,
        metadata: { status },
      },
    });
    return { id: updated.id, status: updated.status };
  }

  async setRoles(userId: string, roleKeys: string[], actor: AuthenticatedActor) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { roles: { include: { role: true } } } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found.');

    const roles = await this.prisma.role.findMany({ where: { key: { in: roleKeys } } });
    if (roles.length !== roleKeys.length) throw new BadRequestException('One or more roles do not exist.');

    if (user.isSuperAdmin && !roleKeys.includes('SUPER_ADMIN')) {
      throw new ForbiddenException('The Super Admin role cannot be removed from the Super Admin account.');
    }
    if (roleKeys.includes('SUPER_ADMIN') && !actor.isSuperAdmin) {
      throw new ForbiddenException('Only a Super Admin can grant the Super Admin role.');
    }

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId } }),
      this.prisma.userRole.createMany({ data: roles.map((r) => ({ userId, roleId: r.id })) }),
    ]);

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user.roles_changed',
        entityType: 'user',
        entityId: userId,
        metadata: { from: user.roles.map((r) => r.role.key), to: roleKeys },
      },
    });
    return { id: userId, roles: roleKeys };
  }

  /** Bring a removed account back, keeping its history and audit trail, with a fresh invitation. */
  async restore(userId: string, actor: AuthenticatedActor) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { roles: true } });
    if (!user) throw new NotFoundException('User not found.');
    if (!user.deletedAt) throw new BadRequestException('This account is not deleted — nothing to restore.');

    const invitation = AuthService.makeInvitation(INVITE_TTL_HOURS);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        deletedAt: null,
        status: UserStatus.INVITED,
        mustChangePassword: true,
        passwordHash: null,
        failedLoginCount: 0,
        lockedUntil: null,
        setupTokenHash: invitation.tokenHash,
        setupTokenExpires: invitation.expiresAt,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user.restored',
        entityType: 'user',
        entityId: userId,
      },
    });
    return {
      id: userId,
      email: user.email,
      status: UserStatus.INVITED,
      activation: {
        token: invitation.token,
        expiresAt: invitation.expiresAt,
        endpoint: 'POST /auth/bootstrap',
        note: 'Share this activation token (or the activation link) with the user. It works once and expires in 48 hours.',
      },
    };
  }

  async remove(userId: string, actor: AuthenticatedActor) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found.');
    if (user.isSuperAdmin) throw new ForbiddenException('The Super Admin account cannot be deleted.');
    if (user.id === actor.id) throw new ForbiddenException('You cannot delete your own account.');

    await this.prisma.user.update({
      where: { id: userId },
      data: { deletedAt: new Date(), status: UserStatus.DEACTIVATED },
    });
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.prisma.auditLog.create({
      data: { actorId: actor.id, actorEmail: actor.email, action: 'user.deleted', entityType: 'user', entityId: userId },
    });
    return { ok: true };
  }

  /** Re-issue an activation token (e.g. the first one was lost or expired). */
  async reissueInvitation(userId: string, actor: AuthenticatedActor) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt) throw new NotFoundException('User not found.');
    if (user.status !== UserStatus.INVITED) {
      throw new BadRequestException('This account is already active. Use a password reset instead.');
    }
    const invitation = AuthService.makeInvitation(INVITE_TTL_HOURS);
    await this.prisma.user.update({
      where: { id: userId },
      data: { setupTokenHash: invitation.tokenHash, setupTokenExpires: invitation.expiresAt },
    });
    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user.invitation_reissued',
        entityType: 'user',
        entityId: userId,
      },
    });
    return { id: userId, activation: { token: invitation.token, expiresAt: invitation.expiresAt } };
  }
}
