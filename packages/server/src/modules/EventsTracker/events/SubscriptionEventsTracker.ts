import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { v5 as uuidv5 } from 'uuid';
import { events } from '@/common/events/events';
import type {
  SubscriptionCheckoutEventPayload,
  SubscriptionEventPayload,
  SubscriptionPaymentEventPayload,
  SubscriptionPlanChangedPayload,
} from '../../Subscription/types';
import { EventTrackerService } from '../EventTracker.service';
import {
  SUBSCRIPTION_CANCELLED,
  SUBSCRIPTION_CHECKOUT_COMPLETED,
  SUBSCRIPTION_CHECKOUT_CREATED,
  SUBSCRIPTION_CHECKOUT_EXPIRED,
  SUBSCRIPTION_PAYMENT_FAILED,
  SUBSCRIPTION_PAYMENT_SUCCEED,
  SUBSCRIPTION_PLAN_CHANGED,
  SUBSCRIPTION_RESUMED,
  SUBSCRIPTION_SUBSCRIBED,
} from '../event-tracker';

@Injectable()
export class SubscriptionEventsTracker {
  /**
   * Use the billing workspace even when Stripe initiates the request.
   */
  constructor(private readonly posthog: EventTrackerService) {}

  /**
   * Record a hosted checkout session once its URL is available.
   */
  @OnEvent(events.subscription.onSubscriptionCheckoutCreated)
  public handleCheckoutCreated(payload: SubscriptionCheckoutEventPayload) {
    this.trackCheckout(SUBSCRIPTION_CHECKOUT_CREATED, payload);
  }

  /**
   * Record verified checkout completion independently of subscription activation.
   */
  @OnEvent(events.subscription.onSubscriptionCheckoutCompleted)
  public handleCheckoutCompleted(payload: SubscriptionCheckoutEventPayload) {
    this.trackCheckout(SUBSCRIPTION_CHECKOUT_COMPLETED, payload);
  }

  /**
   * Record the expiry of an unfinished checkout session.
   */
  @OnEvent(events.subscription.onSubscriptionCheckoutExpired)
  public handleCheckoutExpired(payload: SubscriptionCheckoutEventPayload) {
    this.trackCheckout(SUBSCRIPTION_CHECKOUT_EXPIRED, payload);
  }

  /**
   * Record the activation of a provider-backed subscription.
   */
  @OnEvent(events.subscription.onSubscriptionSubscribed)
  public handleSubscriptionSubscribedEvent(payload: SubscriptionEventPayload) {
    this.track(SUBSCRIPTION_SUBSCRIBED, payload);
  }

  /**
   * Record the withdrawal of a scheduled cancellation.
   */
  @OnEvent(events.subscription.onSubscriptionResumed)
  public handleSubscriptionResumedEvent(payload: SubscriptionEventPayload) {
    this.track(SUBSCRIPTION_RESUMED, payload);
  }

  /**
   * Record cancellation scheduled for the end of the billing period.
   */
  @OnEvent(events.subscription.onSubscriptionCancelled)
  public handleSubscriptionCancelledEvent(payload: SubscriptionEventPayload) {
    this.track(SUBSCRIPTION_CANCELLED, payload);
  }

  /**
   * Include the new plan without disclosing provider identifiers.
   */
  @OnEvent(events.subscription.onSubscriptionPlanChanged)
  public handleSubscriptionPlanChangedEvent(
    payload: SubscriptionPlanChangedPayload,
  ) {
    this.track(SUBSCRIPTION_PLAN_CHANGED, payload, payload.newPlanSlug);
  }

  /**
   * Record a failed subscription payment.
   */
  @OnEvent(events.subscription.onSubscriptionPaymentFailed)
  public handleSubscriptionPaymentFailedEvent(
    payload: SubscriptionEventPayload,
  ) {
    this.track(SUBSCRIPTION_PAYMENT_FAILED, payload);
  }

  /**
   * Give invoice.paid and invoice.payment_succeeded the same capture ID for one paid invoice.
   */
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

  /**
   * Link stages without exposing the Stripe session ID and give retries the same capture ID.
   */
  private trackCheckout(
    event: string,
    {
      tenantId,
      subscriptionSlug,
      stripeCheckoutSessionId,
      planSlug,
    }: SubscriptionCheckoutEventPayload,
  ): void {
    const checkoutKey = uuidv5(
      `urn:bigcapital:tenant:${tenantId}:stripe:checkout:${stripeCheckoutSessionId}`,
      uuidv5.URL,
    );
    this.posthog.trackEventForTenant(tenantId, {
      event,
      uuid: uuidv5(event, checkoutKey),
      properties: {
        subscriptionSlug,
        checkoutKey,
        ...(planSlug && { planSlug }),
      },
    });
  }

  /**
   * Forward only the workspace identity and approved subscription properties.
   */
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
