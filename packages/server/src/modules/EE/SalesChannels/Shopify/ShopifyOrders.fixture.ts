import type { ShopifyMoney, ShopifyOrderPage } from './ShopifyOrders.graphql';

/** Builds a single-currency Shopify MoneyBag without rounding away significant digits. */
export function shopifyMoney(
  amount: string,
  currencyCode = 'USD',
): ShopifyMoney {
  return {
    shopMoney: { amount, currencyCode },
    presentmentMoney: { amount, currencyCode },
  };
}

/** Represents the worked example with a coupon, a taxable delivery and a $110 Shopify Payments sale. */
export function shopifyOrderFixture(currencyCode = 'USD'): ShopifyOrderPage {
  /** Keeps all source amounts in the selected shop currency. */
  function money(amount: string) {
    return shopifyMoney(amount, currencyCode);
  }

  /** Models a ten percent tax payable by the merchant on both lines. */
  function tax(amount: string) {
    return {
      title: 'VAT',
      rate: 0.1,
      source: 'Shopify',
      channelLiable: false,
      priceSet: money(amount),
    };
  }

  const paidAt = '2026-03-16T01:30:00Z';
  return {
    shop: { id: 'gid://shopify/Shop/777', currencyCode },
    order: {
      id: 'gid://shopify/Order/9007199254740993',
      name: '#1001',
      createdAt: '2026-03-16T01:00:00Z',
      updatedAt: paidAt,
      sourceName: 'web',
      displayFinancialStatus: 'PAID',
      test: false,
      cancelledAt: null,
      edited: false,
      returnStatus: 'NO_RETURN',
      fullyPaid: true,
      paymentGatewayNames: ['shopify_payments'],
      currencyCode,
      presentmentCurrencyCode: currencyCode,
      taxesIncluded: false,
      estimatedTaxes: false,
      taxExempt: false,
      disputes: [],
      originalTotalPriceSet: money('110'),
      totalPriceSet: money('110'),
      currentTotalPriceSet: money('110'),
      currentTotalTaxSet: money('10'),
      currentTotalDiscountsSet: money('10'),
      currentShippingPriceSet: money('10'),
      currentTotalDutiesSet: null,
      currentTotalAdditionalFeesSet: null,
      totalTipReceivedSet: money('0'),
      totalReceivedSet: money('110'),
      totalOutstandingSet: money('0'),
      totalRefundedSet: money('0'),
      refunds: [],
      transactionsCount: { count: 1, precision: 'EXACT' },
      transactions: [
        {
          id: 'gid://shopify/OrderTransaction/9007199254740995',
          kind: 'SALE',
          gateway: 'shopify_payments',
          status: 'SUCCESS',
          test: false,
          manualPaymentGateway: false,
          processedAt: paidAt,
          settlementCurrency: currencyCode,
          parentTransaction: null,
          amountSet: money('110'),
        },
      ],
      lineItems: {
        nodes: [
          {
            id: 'gid://shopify/LineItem/1',
            title: 'Workshop',
            quantity: 2,
            currentQuantity: 2,
            isGiftCard: false,
            originalTotalSet: money('100'),
            priceAfterAllDiscountsBeforeTaxesSet: money('90'),
            discountAllocations: [{ allocatedAmountSet: money('10') }],
            taxLines: [tax('9')],
          },
        ],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
      shippingLines: {
        nodes: [
          {
            id: 'gid://shopify/ShippingLine/2',
            title: 'Delivery',
            originalPriceSet: money('10'),
            discountedPriceSet: money('10'),
            discountAllocations: [],
            taxLines: [tax('1')],
          },
        ],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  };
}
