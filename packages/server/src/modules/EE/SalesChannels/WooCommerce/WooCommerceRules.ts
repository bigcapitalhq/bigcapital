import { Features } from '@/common/types/Features';
import type { ChannelRules } from '@/modules/SalesChannels/ChannelConnector';

/** Bind HTTP routes, webhooks and background jobs to the same installation feature. */
export const wooCommerceProvider = {
  id: 'woocommerce',
  feature: Features.WOOCOMMERCE,
} as const;

/** WooCommerce identifies tax rates by numeric ID. */
export const wooCommerceRules: ChannelRules = {
  name: 'WooCommerce',
  taxKey: /^[1-9]\d{0,15}$/,
};
