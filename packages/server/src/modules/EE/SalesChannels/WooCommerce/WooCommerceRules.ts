import type { ChannelRules } from '@/modules/SalesChannels/ChannelConnector';

/** WooCommerce identifies tax rates by numeric ID. */
export const wooCommerceRules: ChannelRules = {
  name: 'WooCommerce',
  taxKey: /^[1-9]\d{0,15}$/,
};
