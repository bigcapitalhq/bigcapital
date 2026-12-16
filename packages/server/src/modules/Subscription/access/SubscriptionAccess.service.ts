import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  constructor(
    private readonly configService: ConfigService,
    private readonly tenancyContext: TenancyContext,

    @Inject(PlanSubscription.name)
    private readonly planSubscriptionModel: typeof PlanSubscription,
  ) {}

  /**
   * Whether the current installation is Bigcapital Cloud.
   */
  public isCloud(): boolean {
    return this.configService.get<boolean>('cloud.hostedOnCloud') === true;
  }

  /**
   * Throws when the current organization cannot write data.
   *
   * Self-hosted installations and contexts without a tenant are always
   * allowed. Cloud organizations need an active paid subscription.
   */
  public async assertCanWrite(): Promise<void> {
    if (!this.isCloud()) return;

    const tenant = await this.getTenantSafe();
    if (!tenant) return;

    if (!(await this.getActiveCloudSubscription(tenant.id))) {
      throw this.buildSubscriptionError();
    }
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
    if (!this.isCloud()) {
      if (options.allowSelfHosted !== false) return;
      throw this.buildFeatureError(feature, options);
    }

    const tenant = await this.getTenantSafe();
    if (!tenant) return;

    const subscription = await this.getActiveCloudSubscription(tenant.id);

    // Inactive organizations keep read-only access to their data.
    if (!subscription) {
      if (options.allowInactive || !isWrite) return;
      throw this.buildSubscriptionError();
    }

    const plan = subscription.plan;
    const familySlug = plan?.familySlug || plan?.slug;

    // The Go plan has access to every feature.
    if (isGoPlanFamily(familySlug) && options.allowGoPlan !== false) {
      return;
    }

    // Explicit plan allow-list for special endpoints.
    if (
      plan &&
      options.allowPlans?.some(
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
   * Returns the active Cloud plan only when a billing provider backs it.
   */
  private async getActiveCloudSubscription(
    tenantId: number,
  ): Promise<SubscriptionWithPlan | undefined> {
    const subscription = (await this.planSubscriptionModel
      .query()
      .findOne({ tenantId, slug: 'main' })
      .withGraphFetched('plan')) as SubscriptionWithPlan | undefined;

    if (
      !subscription?.stripeSubscriptionId &&
      !subscription?.lemonSubscriptionId
    ) {
      return undefined;
    }
    return subscription.active() ? subscription : undefined;
  }

  /** Builds the read-only subscription error. */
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
