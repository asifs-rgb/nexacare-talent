import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedActor, ANY_PERMISSIONS_KEY, PERMISSIONS_KEY } from '../common/decorators';
import { allows } from '../common/permissions';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const anyOf = this.reflector.getAllAndOverride<string[]>(ANY_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length && !anyOf?.length) return true;

    const req = context.switchToHttp().getRequest();
    const actor = req.actor as AuthenticatedActor | undefined;
    if (!actor) throw new ForbiddenException('You do not have access to this action.');

    const ok = required?.length ? allows(actor.permissions, required) : false;
    const okAny = anyOf?.length ? allows(actor.permissions, []) && anyOf.some((p) => allows(actor.permissions, [p])) : false;
    if (!ok && !okAny) throw new ForbiddenException('You do not have permission for this action.');
    return true;
  }
}
