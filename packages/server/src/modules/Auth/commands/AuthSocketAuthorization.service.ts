import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserTenant } from '@/modules/System/models/UserTenant.model';
import type { JwtPayload } from '../Auth.interfaces';
import { TwoFactorPolicyService } from '../two-factor/TwoFactorPolicy.service';
import { MfaMethodRegistry } from '../two-factor/methods/MfaMethodRegistry.service';

@Injectable()
export class AuthSocketAuthorizationService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(UserTenant.name)
    private readonly userTenantModel: typeof UserTenant,
    private readonly policy: TwoFactorPolicyService,
    private readonly mfaMethods: MfaMethodRegistry,
  ) {}

  /**
   * Verifies the dashboard session and resolves its selected workspace outside HTTP guards.
   */
  async authorize(token: unknown, organizationId: unknown) {
    if (
      typeof token !== 'string' ||
      typeof organizationId !== 'string' ||
      !organizationId
    ) {
      throw new UnauthorizedException();
    }
    const { sub, exp } = await this.jwt.verifyAsync<JwtPayload>(token);
    const userId = Number(sub);
    if (!Number.isSafeInteger(userId) || userId <= 0 || !Number.isFinite(exp)) {
      throw new UnauthorizedException();
    }

    const membership = await this.userTenantModel
      .query()
      .joinRelated('user')
      .withGraphJoined('tenant')
      .findOne({
        'user.id': userId,
        'user.active': true,
        'user.verified': true,
        'tenant.organizationId': organizationId,
      });

    if (!membership?.tenant?.isActive) {
      throw new UnauthorizedException();
    }
    if (
      (await this.policy.isRequiredForTenant(membership.tenantId)) &&
      !(await this.mfaMethods.hasAnyEnrolled(userId))
    ) {
      throw new UnauthorizedException();
    }
    return { userId, tenantId: membership.tenantId, expiresAt: exp * 1000 };
  }
}
