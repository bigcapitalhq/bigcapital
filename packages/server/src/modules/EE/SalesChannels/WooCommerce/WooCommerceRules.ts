import type { ChannelRules } from '@/modules/SalesChannels/ChannelConnector';

/** WooCommerce supplies numeric tax IDs and can collect cash on delivery. */
export const wooCommerceRules: ChannelRules = {
  name: 'WooCommerce',
  acceptsCash: true,
  taxKey: /^[1-9]\d{0,15}$/,
};
