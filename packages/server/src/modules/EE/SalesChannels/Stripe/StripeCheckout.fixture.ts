import type Stripe from 'stripe';

/** Builds a direct Stripe Payment Link with a fully captured card payment. */
export function stripeCheckoutFixture(currency = 'usd', total = 11000) {
  const charge = {
    id: 'ch_123',
    object: 'charge',
    payment_intent: 'pi_123',
    amount: total,
    amount_captured: total,
    amount_refunded: 0,
    payment_method_details: { type: 'card' },
    livemode: true,
    created: Date.parse('2026-03-09T03:59:59Z') / 1000,
    status: 'succeeded',
    captured: true,
    paid: true,
    refunded: false,
    refunds: { object: 'list', data: [], has_more: false, url: '/v1/refunds' },
    disputed: false,
    currency,
    balance_transaction: 'txn_123',
    billing_details: { email: 'buyer@example.org' },
  } as Stripe.Charge;
  const intent = {
    id: 'pi_123',
    object: 'payment_intent',
    status: 'succeeded',
    capture_method: 'automatic_async',
    amount: total,
    amount_received: total,
    amount_capturable: 0,
    currency,
    livemode: true,
    latest_charge: charge,
    client_secret: 'private',
  } as Stripe.PaymentIntent;
  const checkoutSession: Partial<Stripe.Checkout.Session> = {
    id: 'cs_live_123',
    object: 'checkout.session',
    amount_total: total,
    amount_subtotal: total,
    total_details: { amount_tax: 0, amount_discount: 0, amount_shipping: null },
    automatic_tax: { enabled: false, liability: null, status: null },
    payment_link: 'plink_123',
    payment_intent: intent,
    currency,
    livemode: true,
    status: 'complete',
    mode: 'payment',
    payment_status: 'paid',
    created: charge.created - 60,
    metadata: { note: 'private' },
    customer_email: 'buyer@example.org',
  };
  const session = checkoutSession as Stripe.Checkout.Session;
  const item: Stripe.LineItem = {
    id: 'li_123',
    object: 'item',
    amount_total: total,
    amount_subtotal: total,
    amount_discount: 0,
    amount_tax: 0,
    currency,
    description: 'Workshop',
    price: null,
    quantity: 1,
  };
  return { session, intent, charge, item };
}
