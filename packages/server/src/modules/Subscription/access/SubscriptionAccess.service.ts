import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isSelfHostedDeployment } from '@/utils/deployment';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { Plan } from '../models/Plan';
import { PlanSubscription } from '../models/PlanSubscription';
import { ERRORS } from '../types';
import type { RequireSubscriptionFeatureOptions } from '../decorators/RequireSubscriptionFeature.decorator';
import {
  isGoPlanFamily,
  planFamilyAllowsFeature,
} from '../SubscriptionFeatures';

type SubscriptionWithPlan = PlanSubscription & { plan?: Plan };

@Injectable()
export class SubscriptionAccessService {
  /**
   * Uses the current tenant and system subscriptions to resolve Cloud access.
   */
  constructor(
    private readonly tenancyContext: TenancyContext,

    @Inject(PlanSubscription.name)
    private readonly planSubscriptionModel: typeof PlanSubscription,
  ) {}

  /**
   * Enforces lapsed plans for background jobs and identifies writes subject to the free limit.
   */
  public async requiresTransactionLimit(tenantId: number): Promise<boolean> {
    if (isSelfHostedDeployment()) return false;

    const subscription = await this.getProviderSubscription(tenantId);
    if (subscription && !subscription.active()) {
      throw this.buildSubscriptionError();
    }
    return !subscription;
  }

  /**
   * Throws when the current organization cannot write data.
   *
   * Self-hosted installations and contexts without a tenant are always
   * allowed. Free Cloud organizations are limited when financial transactions are saved.
   */
  public async assertCanWrite(): Promise<void> {
    if (isSelfHostedDeployment()) return;

    const tenant = await this.getTenantSafe();
    if (!tenant) return;

    await this.requiresTransactionLimit(tenant.id);
  }

  /**
   * Throws when the current organization's plan does not include the feature.
   *
   * Reads remain available after the subscription lapses so users can
   * still access their data. The Go plan is allowed every feature.
   */
  public async assertFeatureAccess(
    feature: string,
    options: RequireSubscriptionFeatureOptions = {},
    isWrite: boolean = true,
  ): Promise<void> {
    // Subscription plans only exist on Bigcapital Cloud. Self-hosted
    // installations keep their existing feature-flag behavior.
    if (isSelfHostedDeployment()) {
      if (options.allowSelfHosted !== false) return;
      throw this.buildFeatureError(feature, options);
    }

    const tenant = options.requirePaid
      ? await this.tenancyContext.getTenant()
      : await this.getTenantSafe();
    if (!tenant) {
      if (options.requirePaid) throw this.buildSubscriptionError();
      return;
    }

    const subscription = await this.getProviderSubscription(tenant.id, true);
    if (options.requirePaid && !subscription?.active()) {
      const message = 'This feature requires a paid subscription.';
      throw new BadRequestException({
        statusCode: 400,
        message,
        errors: [{ type: ERRORS.PAID_REQUIRED, message, payload: { feature } }],
      });
    }

    // Inactive organizations keep read-only access to their data.
    if (subscription && !subscription.active()) {
      if (options.allowInactive || !isWrite) return;
      throw this.buildSubscriptionError();
    }

    const plan = subscription?.plan;
    const familySlug = subscription ? plan?.familySlug || plan?.slug : 'go';

    // The free allowance includes the same features as the Go plan.
    if (isGoPlanFamily(familySlug) && options.allowGoPlan !== false) {
      return;
    }

    // Explicit plan allow-list for special endpoints.
    if (
      plan &&
      options.allowPlans?.some(
        /**
         * Matches either the billing cycle or the whole plan family.
         */
        (slug) => slug === plan.slug || slug === plan.familySlug,
      )
    ) {
      return;
    }

    if (planFamilyAllowsFeature(familySlug, feature)) {
      return;
    }

    throw this.buildFeatureError(feature, options);
  }

  /**
   * Retrieves the current tenant without throwing when the request has no
   * tenant context (for example public or tenant-agnostic routes).
   */
  private async getTenantSafe(): Promise<{ id: number } | undefined> {
    try {
      return await this.tenancyContext.getTenant();
    } catch {
      return undefined;
    }
  }

  /**
   * Returns the provider-backed main subscription even after it lapses.
   */
  private async getProviderSubscription(
    tenantId: number,
    withPlan = false,
  ): Promise<SubscriptionWithPlan | undefined> {
    const query = this.planSubscriptionModel.query();
    if (withPlan) query.withGraphFetched('plan');

    const subscription = await query.findOne({ tenantId, slug: 'main' });
    if (
      subscription?.stripeSubscriptionId ||
      subscription?.lemonSubscriptionId
    ) {
      return subscription;
    }
    return undefined;
  }

  /**
   * Builds the read-only subscription error.
   */
  private buildSubscriptionError(): BadRequestException {
    const message = 'Organization subscription is inactive.';
    return new BadRequestException({
      statusCode: 400,
      message,
      errors: [{ type: ERRORS.SUBSCRIPTION_INACTIVE, message }],
    });
  }

  /**
   * Builds the plan feature denial error.
   */
  private buildFeatureError(
    feature: string,
    options: RequireSubscriptionFeatureOptions,
  ): BadRequestException {
    const label = feature.replace(/_/g, ' ');
    const message =
      options.errorMessage ||
      `The ${label} feature is not included in your current plan.`;

    return new BadRequestException({
      statusCode: 400,
      message,
      errors: [
        {
          type: options.errorType || ERRORS.FEATURE_NOT_AVAILABLE,
          message,
          payload: { feature },
        },
      ],
    });
  }
}
