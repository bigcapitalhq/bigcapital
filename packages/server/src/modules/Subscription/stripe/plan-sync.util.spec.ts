import { ensureStripeProductAndPrice } from './plan-sync.util';

/**
 * Mocks the Stripe catalog operations used during checkout.
 */
const buildStripe = () => ({
  products: {
    create: jest.fn(),
  },
  prices: {
    retrieve: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
  },
});

/**
 * Builds a plan with optional billing terms and local Stripe identifiers.
 */
const buildPlan = (overrides: Record<string, unknown> = {}) => ({
  slug: 'capital-basic-monthly',
  name: 'Capital Basic',
  desc: 'Good for service businesses that just started.',
  familySlug: 'capital-basic',
  price: 10,
  currency: 'USD',
  invoiceInterval: 'month',
  invoicePeriod: 1,
  ...overrides,
});

describe('ensureStripeProductAndPrice', () => {
  const goMonthly = buildPlan({
    slug: 'go-monthly',
    familySlug: 'go',
    name: 'Go',
    price: 20,
  });
  const goPrice = {
    id: 'price_20',
    product: 'prod_go',
    active: true,
    unit_amount: 2000,
    currency: 'usd',
    recurring: { interval: 'month', interval_count: 1 },
  };

  /** Checks that both billing periods send the same product parameters for the shared key. */
  it('provisions monthly and annual Go prices on one product', async () => {
    const stripe = buildStripe();
    stripe.products.create.mockResolvedValue({ id: goPrice.product });
    stripe.prices.list.mockResolvedValue({ data: [] });
    stripe.prices.create.mockResolvedValue({ id: 'price_new' });

    await ensureStripeProductAndPrice(stripe as never, goMonthly);
    await ensureStripeProductAndPrice(stripe as never, {
      ...goMonthly,
      slug: 'go-annually',
      invoiceInterval: 'year',
      price: 180,
    });

    const productRequest = [
      {
        name: goMonthly.name,
        description: goMonthly.desc,
        metadata: { family_slug: 'go' },
      },
      { idempotencyKey: 'bigcapital-product-go' },
    ];
    expect(stripe.products.create.mock.calls).toEqual([
      productRequest,
      productRequest,
    ]);
  });

  it.each([
    {
      slug: 'go-monthly',
      interval: 'month',
      oldCents: 1000,
      price: 20,
      cents: 2000,
    },
    {
      slug: 'go-annually',
      interval: 'year',
      oldCents: 9000,
      price: 180,
      cents: 18000,
    },
  ])(
    'creates the current $slug price on the existing Go product',
    /**
     * Verifies that a stored legacy price cannot override the current offer.
     */
    async ({ slug, interval, oldCents, price, cents }) => {
      const stripe = buildStripe();
      const recurring = { interval, interval_count: 1 };
      stripe.prices.retrieve.mockResolvedValue({
        ...goPrice,
        id: 'price_old',
        unit_amount: oldCents,
        recurring,
      });
      stripe.prices.list.mockResolvedValue({ data: [] });
      stripe.prices.create.mockResolvedValue({ id: 'price_new' });

      const result = await ensureStripeProductAndPrice(stripe as never, {
        ...goMonthly,
        slug,
        invoiceInterval: interval,
        price,
        stripePriceId: 'price_old',
      });

      expect(stripe.products.create).not.toHaveBeenCalled();
      expect(stripe.prices.create).toHaveBeenCalledWith(
        expect.objectContaining({
          product: goPrice.product,
          unit_amount: cents,
          currency: 'usd',
          recurring,
          metadata: { family_slug: 'go', plan_slug: slug },
          lookup_key: `bigcapital_${slug}_${cents}`,
        }),
        { idempotencyKey: `bigcapital-price-${slug}-${cents}` },
      );
      expect(result.priceId).toBe('price_new');
    },
  );

  /** Verifies that a new database can reuse the current Stripe price. */
  it('recovers both IDs from the $20 lookup key', async () => {
    const stripe = buildStripe();
    stripe.prices.list.mockResolvedValue({ data: [goPrice] });

    const result = await ensureStripeProductAndPrice(
      stripe as never,
      goMonthly,
    );

    expect(stripe.prices.list).toHaveBeenCalledWith(
      expect.objectContaining({ lookup_keys: ['bigcapital_go-monthly_2000'] }),
    );
    expect(result).toEqual({ productId: goPrice.product, priceId: goPrice.id });
    expect(stripe.products.create).not.toHaveBeenCalled();
    expect(stripe.prices.create).not.toHaveBeenCalled();
  });

  /** Prevents checkout from using a misconfigured Stripe lookup key. */
  it('rejects a $10 price returned under the $20 key', async () => {
    const stripe = buildStripe();
    stripe.prices.list.mockResolvedValue({
      data: [{ ...goPrice, unit_amount: 1000 }],
    });

    await expect(
      ensureStripeProductAndPrice(stripe as never, goMonthly),
    ).rejects.toThrow('does not match the plan');
  });

  it('creates a product and a price when the plan has no Stripe ids', async () => {
    const stripe = buildStripe();
    stripe.products.create.mockResolvedValue({ id: 'prod_123' });
    stripe.prices.list.mockResolvedValue({ data: [] });
    stripe.prices.create.mockResolvedValue({ id: 'price_123' });

    const result = await ensureStripeProductAndPrice(
      stripe as never,
      buildPlan() as never,
    );

    expect(stripe.products.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Capital Basic' }),
      { idempotencyKey: 'bigcapital-product-capital-basic' },
    );
    expect(stripe.prices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        product: 'prod_123',
        unit_amount: 1000,
        currency: 'usd',
        lookup_key: 'bigcapital_capital-basic-monthly_1000',
      }),
      { idempotencyKey: 'bigcapital-price-capital-basic-monthly-1000' },
    );
    expect(result).toEqual({ productId: 'prod_123', priceId: 'price_123' });
  });

  it('reuses an existing matching price', async () => {
    const stripe = buildStripe();
    stripe.prices.retrieve.mockResolvedValue({
      id: 'price_existing',
      active: true,
      unit_amount: 1000,
      currency: 'usd',
      recurring: { interval: 'month', interval_count: 1 },
    });

    const result = await ensureStripeProductAndPrice(
      stripe as never,
      buildPlan({
        stripeProductId: 'prod_123',
        stripePriceId: 'price_existing',
      }) as never,
    );

    expect(stripe.products.create).not.toHaveBeenCalled();
    expect(stripe.prices.create).not.toHaveBeenCalled();
    expect(result).toEqual({
      productId: 'prod_123',
      priceId: 'price_existing',
    });
  });
});
