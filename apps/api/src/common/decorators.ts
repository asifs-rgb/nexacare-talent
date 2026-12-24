import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const PERMISSIONS_KEY = 'permissions';
export const RequirePermissions = (...permissions: string[]) => SetMetadata(PERMISSIONS_KEY, permissions);

/** Any one of these permissions is enough (e.g. "see all leads" or "see my leads"). */
export const ANY_PERMISSIONS_KEY = 'anyPermissions';
export const RequireAnyPermissions = (...permissions: string[]) => SetMetadata(ANY_PERMISSIONS_KEY, permissions);

export interface AuthenticatedActor {
  id: string;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
  roles: string[];
  permissions: string[];
  organizationId?: string | null;
}

export const Actor = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthenticatedActor => {
  const req = ctx.switchToHttp().getRequest();
  return req.actor as AuthenticatedActor;
});
