import { z } from 'zod';

// Query only the accounting facts. Shopify's customer, receipt, note and
// custom attribute fields can contain buyer information.
export const orderIndexQuery = `
  query ShopifyOrderIndex($search: String!, $after: String) {
    orders(first: 100, after: $after, sortKey: UPDATED_AT, query: $search) {
      nodes { id updatedAt }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const moneyFields = `{
  shopMoney { amount currencyCode }
  presentmentMoney { amount currencyCode }
}`;
const lineFields = `
  id title
  taxLines { title rate source channelLiable priceSet ${moneyFields} }
  discountAllocations { allocatedAmountSet ${moneyFields} }
`;

// Transactions and refunds are arrays rather than connections. Compare the
// transaction count and reject a saturated refund array before using either.
export const orderQuery = `
  query ShopifyOrder($id: ID!, $itemsAfter: String, $shippingAfter: String,
                     $items: Boolean!, $shipping: Boolean!) {
    shop { id currencyCode }
    order(id: $id) {
      id name updatedAt createdAt sourceName displayFinancialStatus
      test cancelledAt edited returnStatus fullyPaid paymentGatewayNames
      currencyCode presentmentCurrencyCode taxesIncluded estimatedTaxes taxExempt
      disputes { id }
      originalTotalPriceSet ${moneyFields}
      totalPriceSet ${moneyFields}
      currentTotalPriceSet ${moneyFields}
      currentTotalTaxSet ${moneyFields}
      currentTotalDiscountsSet ${moneyFields}
      currentShippingPriceSet ${moneyFields}
      currentTotalDutiesSet ${moneyFields}
      currentTotalAdditionalFeesSet ${moneyFields}
      totalTipReceivedSet ${moneyFields}
      totalReceivedSet ${moneyFields}
      totalOutstandingSet ${moneyFields}
      totalRefundedSet ${moneyFields}
      refunds(first: 50) { id processedAt }
      transactionsCount { count precision }
      transactions(first: 50) {
        id kind status gateway test manualPaymentGateway processedAt
        settlementCurrency parentTransaction { id } amountSet ${moneyFields}
      }
      lineItems(first: 20, after: $itemsAfter) @include(if: $items) {
        nodes {
          ${lineFields}
          quantity currentQuantity isGiftCard
          originalTotalSet ${moneyFields}
          priceAfterAllDiscountsBeforeTaxesSet ${moneyFields}
        }
        pageInfo { hasNextPage endCursor }
      }
      shippingLines(first: 5, after: $shippingAfter) @include(if: $shipping) {
        nodes {
          ${lineFields}
          originalPriceSet ${moneyFields}
          discountedPriceSet ${moneyFields}
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const timestamp = z.string().datetime({ offset: true });
const pageInfo = z.object({
  hasNextPage: z.boolean(),
  endCursor: z.string().min(1).nullable(),
});
const orderIdentity = z.object({
  id: z
    .string()
    .regex(/^gid:\/\/shopify\/Order\/[1-9]\d*$/)
    .max(64),
  updatedAt: timestamp,
});
export const orderIndexSchema = z.object({
  orders: z.object({ nodes: z.array(orderIdentity).max(100), pageInfo }),
});

const currency = z.string().regex(/^[A-Z]{3}$/);
const money = z.object({
  currencyCode: currency,
  amount: z
    .string()
    .max(64)
    .regex(/^-?\d+(?:\.\d+)?$/),
});
const bag = z.object({ shopMoney: money, presentmentMoney: money });
const line = z.object({
  id: z.string().min(1),
  title: z.string(),
  discountAllocations: z.array(z.object({ allocatedAmountSet: bag })),
  taxLines: z.array(
    z.object({
      title: z.string(),
      source: z.string().nullable(),
      rate: z.number().finite().nullable(),
      channelLiable: z.boolean().nullable(),
      priceSet: bag,
    }),
  ),
});
const item = line.extend({
  quantity: z.number().int().nonnegative(),
  currentQuantity: z.number().int().nonnegative(),
  isGiftCard: z.boolean(),
  originalTotalSet: bag,
  priceAfterAllDiscountsBeforeTaxesSet: bag,
});
const shipping = line.extend({
  id: z.string().min(1).nullable(),
  originalPriceSet: bag,
  discountedPriceSet: bag,
});
const transactionId = z
  .string()
  .regex(/^gid:\/\/shopify\/OrderTransaction\/[1-9]\d*$/)
  .max(191);
const transaction = z.object({
  id: transactionId,
  kind: z.string(),
  status: z.string(),
  gateway: z.string().nullable(),
  test: z.boolean(),
  manualPaymentGateway: z.boolean(),
  processedAt: timestamp.nullable(),
  settlementCurrency: currency.nullable(),
  parentTransaction: z.object({ id: transactionId }).nullable(),
  amountSet: bag,
});

export const orderSchema = z.object({
  shop: z.object({
    id: z.string().regex(/^gid:\/\/shopify\/Shop\/[1-9]\d*$/),
    currencyCode: currency,
  }),
  order: orderIdentity.extend({
    name: z.string().min(1),
    createdAt: timestamp,
    sourceName: z.string().nullable(),
    displayFinancialStatus: z.string().nullable(),
    test: z.boolean(),
    cancelledAt: timestamp.nullable(),
    edited: z.boolean(),
    returnStatus: z.string(),
    fullyPaid: z.boolean(),
    paymentGatewayNames: z.array(z.string()),
    currencyCode: currency,
    presentmentCurrencyCode: currency,
    taxesIncluded: z.boolean(),
    estimatedTaxes: z.boolean(),
    taxExempt: z.boolean(),
    disputes: z.array(z.object({ id: z.string() })),
    originalTotalPriceSet: bag,
    totalPriceSet: bag,
    currentTotalPriceSet: bag,
    currentTotalTaxSet: bag,
    currentTotalDiscountsSet: bag,
    currentShippingPriceSet: bag,
    currentTotalDutiesSet: bag.nullable(),
    currentTotalAdditionalFeesSet: bag.nullable(),
    totalTipReceivedSet: bag,
    totalReceivedSet: bag,
    totalOutstandingSet: bag,
    totalRefundedSet: bag,
    refunds: z
      .array(z.object({ id: z.string().min(1), processedAt: timestamp }))
      .max(49),
    transactionsCount: z.object({
      count: z.number().int(),
      precision: z.literal('EXACT'),
    }),
    transactions: z.array(transaction).max(50),
    lineItems: z.object({ nodes: z.array(item).max(20), pageInfo }).optional(),
    shippingLines: z
      .object({ nodes: z.array(shipping).max(5), pageInfo })
      .optional(),
  }),
});

export type ShopifyOrderPage = z.infer<typeof orderSchema>;
export type ShopifyMoney = z.infer<typeof bag>;
export type ShopifyLine = z.infer<typeof item> | z.infer<typeof shipping>;
