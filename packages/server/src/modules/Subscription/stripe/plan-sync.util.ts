import type Stripe from 'stripe';

interface StripePlanLike {
  slug: string;
  name: string;
  desc?: string;
  familySlug?: string;
  price: number | string;
  currency?: string;
  invoiceInterval?: string;
  invoicePeriod?: number | string;
  stripeProductId?: string;
  stripePriceId?: string;
}

interface StripePlanArtifacts {
  productId: string;
  priceId: string;
}

/**
 * Converts a catalog price to Stripe's integer cents.
 */
const toCents = (price: number | string): number =>
  Math.round(Number(price) * 100);

/**
 * Gets the product ID from either form of a Stripe price.
 */
const getProductId = (price: Stripe.Price): string =>
  typeof price.product === 'string' ? price.product : price.product.id;

/**
 * Ensures the given subscription plan has a matching Stripe product and price.
 * Prices are reused through deterministic lookup keys so repeated runs do not
 * create duplicates.
 */
export async function ensureStripeProductAndPrice(
  stripe: Stripe,
  plan: StripePlanLike,
): Promise<StripePlanArtifacts> {
  const amount = toCents(plan.price);
  const currency = (plan.currency || 'USD').toLowerCase();
  const interval = (plan.invoiceInterval || 'month') as
    | 'day'
    | 'week'
    | 'month'
    | 'year';
  const intervalCount = Number(plan.invoicePeriod) || 1;
  const familySlug = plan.familySlug || plan.slug;

  let productId = plan.stripeProductId;

  /**
   * Verifies the amount, currency and billing period before reusing a Stripe price.
   */
  const matchesPlan = (price: Stripe.Price): boolean =>
    price.active &&
    price.unit_amount === amount &&
    price.currency === currency &&
    price.recurring?.interval === interval &&
    price.recurring.interval_count === intervalCount;

  if (plan.stripePriceId) {
    try {
      const existing = await stripe.prices.retrieve(plan.stripePriceId);
      // Recover the product id when only the price id was persisted.
      productId ||= getProductId(existing);
      // Reuse the existing price when it still matches the plan definition.
      if (matchesPlan(existing)) {
        return { productId, priceId: existing.id };
      }
    } catch {
      // The price was deleted in Stripe. Look up the current price before creating a new one.
    }
  }

  const lookupKey = `bigcapital_${plan.slug}_${amount}`;
  const existingPrices = await stripe.prices.list({
    lookup_keys: [lookupKey],
    active: true,
    limit: 1,
  });

  // A pre-provisioned price can restore both IDs on a fresh database.
  const existing = existingPrices.data[0];
  if (existing) {
    const existingProductId = getProductId(existing);
    if (
      !matchesPlan(existing) ||
      (productId && productId !== existingProductId)
    ) {
      throw new Error(`Stripe price for ${lookupKey} does not match the plan.`);
    }
    return { productId: existingProductId, priceId: existing.id };
  }

  // If neither price exists in Stripe, create a product when needed.
  if (!productId) {
    const product = await stripe.products.create(
      {
        name: plan.name,
        description: plan.desc || undefined,
        // All billing periods share the product key, so keep the plan slug on the price.
        metadata: { family_slug: familySlug },
      },
      { idempotencyKey: `bigcapital-product-${familySlug}` },
    );
    productId = product.id;
  }

  const price = await stripe.prices.create(
    {
      product: productId,
      unit_amount: amount,
      currency,
      recurring: { interval, interval_count: intervalCount },
      metadata: {
        family_slug: familySlug,
        plan_slug: plan.slug,
      },
      lookup_key: lookupKey,
    },
    { idempotencyKey: `bigcapital-price-${plan.slug}-${amount}` },
  );

  return { productId, priceId: price.id };
}
