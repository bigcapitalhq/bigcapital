export const ERRORS = {
  BASE_URL_NOT_CONFIGURED: 'BASE_URL_NOT_CONFIGURED',
  BILLING_NOT_AVAILABLE: 'BILLING_NOT_AVAILABLE',
  STRIPE_BILLING_NOT_CONFIGURED: 'STRIPE_BILLING_NOT_CONFIGURED',
  STRIPE_PLAN_NOT_LINKED: 'STRIPE_PLAN_NOT_LINKED',
  STRIPE_CUSTOMER_NOT_FOUND: 'STRIPE_CUSTOMER_NOT_FOUND',
  STRIPE_SUBSCRIPTION_NOT_FOUND: 'STRIPE_SUBSCRIPTION_NOT_FOUND',
  STRIPE_CHECKOUT_SESSION_FAILED: 'STRIPE_CHECKOUT_SESSION_FAILED',
  STRIPE_SESSION_NOT_FOUND: 'STRIPE_SESSION_NOT_FOUND',
  SUBSCRIPTION_NOT_EXIST: 'SUBSCRIPTION_NOT_EXIST',
  SUBSCRIPTION_ALREADY_CANCELED: 'SUBSCRIPTION_ALREADY_CANCELED',
  SUBSCRIPTION_ALREADY_ACTIVE: 'SUBSCRIPTION_ALREADY_ACTIVE',
  SUBSCRIPTION_INACTIVE: 'ORGANIZATION.SUBSCRIPTION.INACTIVE',
  TRANSACTION_LIMIT_REACHED:
    'ORGANIZATION.SUBSCRIPTION.TRANSACTION_LIMIT_REACHED',
  PAID_REQUIRED: 'ORGANIZATION.SUBSCRIPTION.PAID_REQUIRED',
  FEATURE_NOT_AVAILABLE: 'ORGANIZATION.SUBSCRIPTION.FEATURE_NOT_AVAILABLE',
};

export interface IStripeCheckoutSession {
  url: string;
  sessionId: string;
}

export interface IStripePortalSession {
  url: string;
}

export interface SubscriptionEventPayload {
  tenantId: number;
  subscriptionSlug: string;
}

export interface SubscriptionCheckoutEventPayload
  extends SubscriptionEventPayload {
  stripeCheckoutSessionId: string;
  planSlug?: string;
}

export interface SubscriptionPlanChangedPayload
  extends SubscriptionEventPayload {
  newPlanSlug: string;
}

export interface SubscriptionPaymentEventPayload
  extends SubscriptionEventPayload {
  stripeInvoiceId: string;
}
