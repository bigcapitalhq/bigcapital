import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_ROUTE } from '../Auth.constants';

const IS_IGNORE_USER_VERIFIED = 'IS_IGNORE_USER_VERIFIED';

/** Allows a single authenticated handler to support pending email verification. */
export const IgnoreUserVerifiedRoute = (): MethodDecorator =>
  SetMetadata(IS_IGNORE_USER_VERIFIED, true);

@Injectable()
export class EnsureUserVerifiedGuard implements CanActivate {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly reflector: Reflector,
  ) {}

  /**
   * Requires a verified account on protected routes outside the verification flow.
   * @param {ExecutionContext} context
   * @returns {Promise<boolean>}
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isIgnoredUserVerified = this.reflector.get<boolean>(
      IS_IGNORE_USER_VERIFIED,
      context.getHandler(),
    );
    const isPublic = this.reflector.getAllAndOverride<boolean>(
      IS_PUBLIC_ROUTE,
      [context.getHandler(), context.getClass()],
    );
    // Skip verification only for public routes and explicitly marked handlers.
    if (isPublic || isIgnoredUserVerified) {
      return true;
    }
    const systemUser = await this.tenancyContext.getSystemUser();

    if (!systemUser.verified) {
      throw new UnauthorizedException(
        `The user is not verified yet, check out your mail inbox.`,
      );
    }
    return true;
  }
}
