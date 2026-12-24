import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { v5 as uuidv5 } from 'uuid';
import { events } from '@/common/events/events';
import type {
  SubscriptionEventPayload,
  SubscriptionPaymentEventPayload,
  SubscriptionPlanChangedPayload,
} from '../../Subscription/types';
import { EventTrackerService } from '../EventTracker.service';
import {
  SUBSCRIPTION_CANCELLED,
  SUBSCRIPTION_PAYMENT_FAILED,
  SUBSCRIPTION_PAYMENT_SUCCEED,
  SUBSCRIPTION_PLAN_CHANGED,
  SUBSCRIPTION_RESUMED,
  SUBSCRIPTION_SUBSCRIBED,
} from '../event-tracker';

@Injectable()
export class SubscriptionEventsTracker {
  /** Use the billing workspace even when Stripe initiates the request. */
  constructor(private readonly posthog: EventTrackerService) {}

  /** Record the activation of a provider-backed subscription. */
  @OnEvent(events.subscription.onSubscriptionSubscribed)
  public handleSubscriptionSubscribedEvent(payload: SubscriptionEventPayload) {
    this.track(SUBSCRIPTION_SUBSCRIBED, payload);
  }

  /** Record the withdrawal of a scheduled cancellation. */
  @OnEvent(events.subscription.onSubscriptionResumed)
  public handleSubscriptionResumedEvent(payload: SubscriptionEventPayload) {
    this.track(SUBSCRIPTION_RESUMED, payload);
  }

  /** Record cancellation scheduled for the end of the billing period. */
  @OnEvent(events.subscription.onSubscriptionCancelled)
  public handleSubscriptionCancelledEvent(payload: SubscriptionEventPayload) {
    this.track(SUBSCRIPTION_CANCELLED, payload);
  }

  /** Include the new plan without disclosing provider identifiers. */
  @OnEvent(events.subscription.onSubscriptionPlanChanged)
  public handleSubscriptionPlanChangedEvent(
    payload: SubscriptionPlanChangedPayload,
  ) {
    this.track(SUBSCRIPTION_PLAN_CHANGED, payload, payload.newPlanSlug);
  }

  /** Record a failed subscription payment. */
  @OnEvent(events.subscription.onSubscriptionPaymentFailed)
  public handleSubscriptionPaymentFailedEvent(
    payload: SubscriptionEventPayload,
  ) {
    this.track(SUBSCRIPTION_PAYMENT_FAILED, payload);
  }

  /** Give invoice.paid and invoice.payment_succeeded the same capture ID for one paid invoice. */
  @OnEvent(events.subscription.onSubscriptionPaymentSucceed)
  public handleSubscriptionPaymentSucceedEvent({
    tenantId,
    subscriptionSlug,
    stripeInvoiceId,
  }: SubscriptionPaymentEventPayload) {
    this.posthog.trackEventForTenant(tenantId, {
      event: SUBSCRIPTION_PAYMENT_SUCCEED,
      uuid: uuidv5(
        `urn:bigcapital:tenant:${tenantId}:stripe:invoice-paid:${stripeInvoiceId}`,
        uuidv5.URL,
      ),
      properties: { subscriptionSlug },
    });
  }

  /** Forward only the workspace identity and approved subscription properties. */
  private track(
    event: string,
    { tenantId, subscriptionSlug }: SubscriptionEventPayload,
    newPlanSlug?: string,
  ): void {
    this.posthog.trackEventForTenant(tenantId, {
      event,
      properties: newPlanSlug
        ? { subscriptionSlug, newPlanSlug }
        : { subscriptionSlug },
    });
  }
}
