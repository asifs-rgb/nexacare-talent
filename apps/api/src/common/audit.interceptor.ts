import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedActor } from './decorators';

const MUTATING = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

/** Records every mutating API call with the actor, the route and the outcome. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Audit');

  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    if (!MUTATING.has(req.method)) return next.handle();

    const startedAt = Date.now();
    const actor = req.actor as AuthenticatedActor | undefined;
    const path: string = req.originalUrl || req.url;

    return next.handle().pipe(
      tap({
        next: () => void this.write(req, actor, path, true, Date.now() - startedAt),
        error: () => void this.write(req, actor, path, false, Date.now() - startedAt),
      }),
    );
  }

  private async write(
    req: { method: string; ip?: string; headers?: Record<string, unknown>; params?: Record<string, string>; body?: Record<string, unknown> },
    actor: AuthenticatedActor | undefined,
    path: string,
    ok: boolean,
    ms: number,
  ): Promise<void> {
    try {
      // Skip noisy or sensitive endpoints.
      if (/\/auth\/(login|refresh|logout|bootstrap)/.test(path)) return;
      const segments = path.split('?')[0].split('/').filter(Boolean);
      const entityType = segments[0] ?? 'unknown';
      const entityId = req.params?.id ?? (typeof req.body?.id === 'string' ? req.body.id : undefined);
      await this.prisma.auditLog.create({
        data: {
          actorId: actor?.id ?? null,
          actorEmail: actor?.email ?? null,
          action: `${entityType}.${req.method.toLowerCase()}`,
          entityType,
          entityId: entityId ?? null,
          metadata: { path, ok, durationMs: ms },
          ip: req.ip ?? null,
          userAgent: String(req.headers?.['user-agent'] ?? '').slice(0, 250) || null,
        },
      });
    } catch (e) {
      this.logger.warn(`audit write failed: ${(e as Error).message}`);
    }
  }
}
