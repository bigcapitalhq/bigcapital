import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Ability } from '@casl/ability';
import type { Request } from 'express';
import {
  REQUIRED_PERMISSION_KEY,
  RequiredPermission,
} from './RequirePermission.decorator';

/**
 * Guard that checks CASL `ability` on the request (attached by AuthorizationGuard).
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permissions = this.reflector.getAllAndOverride<RequiredPermission[]>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!permissions?.length) {
      return true;
    }

    const { ability } = context
      .switchToHttp()
      .getRequest<Request & { ability?: Ability }>();

    if (!ability) {
      throw new ForbiddenException(
        'Ability instance not found. Ensure AuthorizationGuard is applied.',
      );
    }

    for (const { ability: action, subject } of permissions) {
      if (!ability.can(action, subject)) {
        throw new ForbiddenException(
          `You do not have permission to ${action} ${subject}`,
        );
      }
    }

    return true;
  }
}
