import { Module } from '@nestjs/common';
import { SocketModule } from '../Socket/Socket.module';
import { SubscribeFreeOnSignupCommunity } from './subscribers/SubscribeFreeOnSignupCommunity';
import { TriggerInvalidateCacheOnSubscriptionChange } from './subscribers/TriggerInvalidateCacheOnSubscriptionChange';
import { SubscriptionsController } from './Subscriptions.controller';
import { InjectSystemModel } from '../System/SystemModels/SystemModels.module';
import { PlanSubscription } from './models/PlanSubscription';
import { Plan } from './models/Plan';
import { StripeWebhookEvent } from './models/StripeWebhookEvent';
import { TenantTransactionUsage } from './models/TenantTransactionUsage';
import { TenantTransactionUsageRecord } from './models/TenantTransactionUsageRecord';
import { SubscriptionApplication } from './SubscriptionApplication';
import { TenancyModule } from '../Tenancy/Tenancy.module';
import { NewSubscriptionService } from './commands/NewSubscription.service';
import { GetSubscriptionsService } from './queries/GetSubscriptions.service';
import { PlanSubscriptionRepository } from './repositories/PlanSubscription.repository';
import { GetPlansService } from './stripe/GetPlans.service';
import { StripeBillingService } from './stripe/StripeBillingService';
import { StripePlanSyncService } from './stripe/StripePlanSyncService';
import { CreateStripeCheckoutSessionService } from './stripe/CreateStripeCheckoutSession.service';
import { CreateStripePortalSessionService } from './stripe/CreateStripePortalSession.service';
import { SyncStripeCheckoutSessionService } from './stripe/SyncStripeCheckoutSession.service';
import { ChangeStripeSubscriptionService } from './stripe/ChangeStripeSubscription.service';
import { CancelStripeSubscriptionService } from './stripe/CancelStripeSubscription.service';
import { ResumeStripeSubscriptionService } from './stripe/ResumeStripeSubscription.service';
import { SyncStripeSubscriptionService } from './stripe/SyncStripeSubscription.service';
import { StripeBillingWebhooksService } from './stripe/StripeBillingWebhooks.service';
import { StripeBillingWebhooksController } from './stripe/StripeBillingWebhooks.controller';
import { SubscriptionAccessService } from './access/SubscriptionAccess.service';
import { SubscriptionAccessGuard } from './guards/SubscriptionAccess.guard';
import { FreeTransactionUsageService } from './access/FreeTransactionUsage.service';
import { BankTransactionUsageSubscriber } from './subscribers/BankTransactionUsageSubscriber';
import { TrackFinancialTransactions } from './subscribers/TrackFinancialTransactions';
import { APP_GUARD } from '@nestjs/core';

const models = [
  InjectSystemModel(Plan),
  InjectSystemModel(PlanSubscription),
  InjectSystemModel(StripeWebhookEvent),
  InjectSystemModel(TenantTransactionUsage),
  InjectSystemModel(TenantTransactionUsageRecord),
];

@Module({
  imports: [TenancyModule, SocketModule],
  providers: [
    ...models,
    PlanSubscriptionRepository,
    NewSubscriptionService,
    GetSubscriptionsService,
    GetPlansService,
    StripeBillingService,
    StripePlanSyncService,
    CreateStripeCheckoutSessionService,
    CreateStripePortalSessionService,
    SyncStripeCheckoutSessionService,
    ChangeStripeSubscriptionService,
    CancelStripeSubscriptionService,
    ResumeStripeSubscriptionService,
    SyncStripeSubscriptionService,
    StripeBillingWebhooksService,
    SubscribeFreeOnSignupCommunity,
    TriggerInvalidateCacheOnSubscriptionChange,
    SubscriptionApplication,
    SubscriptionAccessService,
    FreeTransactionUsageService,
    BankTransactionUsageSubscriber,
    TrackFinancialTransactions,
    SubscriptionAccessGuard,
    {
      provide: APP_GUARD,
      useClass: SubscriptionAccessGuard,
    },
  ],
  controllers: [SubscriptionsController, StripeBillingWebhooksController],
  exports: [...models, SubscriptionAccessService, SubscriptionAccessGuard],
})
export class SubscriptionModule {}
