import type { ChannelRules } from '@/modules/SalesChannels/ChannelConnector';

/** Requires a captured Shopify Payments sale and the matching bank clearing account. */
export const shopifyRules: ChannelRules = {
  name: 'Shopify',
  acceptsCash: false,
  taxKey: /^s[a-f0-9]{32}$/,
  /** Only a single Shopify Payments clearing account can fund a supported order. */
  gatewayIssue(methods) {
    if (methods.size !== 1 || !methods.has('shopify_payments'))
      return 'Select a bank clearing account for Shopify Payments.';
  },
  /** Recheck the source evidence when presenting and approving a saved snapshot. */
  orderIssue(order) {
    if (
      order.method !== 'shopify_payments' ||
      order.sourceStatus !== 'PAID' ||
      !order.transactionId ||
      order.refundTotal !== 0
    )
      return 'Confirm a fully paid Shopify Payments order without refunds.';
  },
};
