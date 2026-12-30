import { Features } from '@/common/types/Features';
import { channelProviderId } from '@/modules/SalesChannels/ChannelIdentifiers';
import type { ChannelDefaultNames } from '../shared/mappings/ChannelDefaultMappings.service';
import type {
  ChannelPaymentMethod,
  ChannelRules,
} from '@/modules/SalesChannels/ChannelConnector';

/** Bind HTTP routes, webhooks and background jobs to the same installation feature. */
export const wooCommerceProvider = {
  id: channelProviderId('woocommerce'),
  feature: Features.WOOCOMMERCE,
} as const;

/** Retain the customer and income account names shared by existing WooCommerce stores. */
export const wooCommerceDefaultNames: ChannelDefaultNames = {
  customer: 'WooCommerce Customers',
  sales: 'WooCommerce Sales Income',
  shipping: 'WooCommerce Shipping Income',
  fee: 'WooCommerce Fee Income',
};

/** WooCommerce uses numeric tax and refund IDs and two verified payment methods. */
export const wooCommerceRules: ChannelRules = {
  name: 'WooCommerce',
  taxKey: /^[1-9]\d{0,15}$/,
  refundKey: /^[1-9]\d{0,15}$/,
  gatewayKey: /^[a-zA-Z0-9_.-]{1,100}$/,
  paymentMethods: new Map<string, ChannelPaymentMethod>([
    ['woocommerce_payments', { kind: 'clearing', label: 'WooPayments' }],
    [
      'cod',
      {
        kind: 'cashOnDelivery',
        label: 'Cash on delivery',
        searchAliases: ['الدفع عند الاستلام'],
        referenceSuffix: ' COD',
      },
    ],
  ]),
};
