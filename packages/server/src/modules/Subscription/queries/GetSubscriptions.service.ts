import { Inject, Injectable } from '@nestjs/common';
import { isCloudDeployment } from '@/utils/deployment';
import { FreeTransactionUsageService } from '../access/FreeTransactionUsage.service';
import { GetSubscriptionsTransformer } from './GetSubscriptionsTransformer';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { PlanSubscription } from '../models/PlanSubscription';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';

@Injectable()
export class GetSubscriptionsService {
  /**
   * Reads billing and usage for the current organization.
   */
  constructor(
    private readonly usage: FreeTransactionUsageService,
    private readonly transformer: TransformerInjectable,
    private readonly tenancyContext: TenancyContext,

    @Inject(PlanSubscription.name)
    private readonly planSubscriptionModel: typeof PlanSubscription,
  ) {}

  /**
   * Returns subscriptions and the remaining free allowance for eligible Cloud organizations.
   */
  public async getSubscriptions() {
    const tenant = await this.tenancyContext.getTenant();
    const subscriptions = await this.planSubscriptionModel
      .query()
      .where('tenant_id', tenant.id)
      .modify('publicSubscriptions')
      .withGraphFetched('plan');

    // publicSubscriptions only returns provider-backed plans on Cloud, including lapsed ones.
    const free =
      isCloudDeployment() &&
      !subscriptions.some(
        /**
         * The primary plan controls the organization's allowance.
         */
        (subscription) => subscription.slug === 'main',
      );
    return {
      subscriptions: await this.transformer.transform(
        subscriptions,
        new GetSubscriptionsTransformer(),
        {},
      ),
      ...(free && {
        freeTransactions: await this.usage.getUsage(tenant.id),
      }),
    };
  }
}
