import { TenantRepository } from '@/common/repository/TenantRepository';
import type { SubscriptionPayload } from '@/interfaces/SubscriptionPlan';
import { SubscriptionPeriod } from '../SubscriptionPeriod';
import { PlanSubscription } from '../models/PlanSubscription';
import { Inject, Injectable } from '@nestjs/common';
import { PartialModelObject } from 'objection';

@Injectable()
export class PlanSubscriptionRepository extends TenantRepository {
  constructor(
    @Inject(PlanSubscription.name)
    private readonly planSubscriptionModel: typeof PlanSubscription,
  ) {
    super();
  }

  /**
   * Uses the system model registered by the subscription module.
   */
  get model(): typeof PlanSubscription {
    return this.planSubscriptionModel;
  }

  /**
   * Records a new subscription for the associated tenant.
   */
  newSubscription(
    tenantId: number,
    planId: number,
    invoiceInterval: 'month' | 'year',
    invoicePeriod: number,
    subscriptionSlug: string,
    payload?: SubscriptionPayload,
  ) {
    const period = new SubscriptionPeriod(invoiceInterval, invoicePeriod);
    const model: PartialModelObject<PlanSubscription> = {
      tenantId,
      slug: subscriptionSlug,
      planId,
      startsAt: period.getStartDate(),
      endsAt: period.getEndDate(),
      stripeSubscriptionId: payload?.stripeSubscriptionId || null,
    };
    return this.model.query().insert({ ...model });
  }
}
