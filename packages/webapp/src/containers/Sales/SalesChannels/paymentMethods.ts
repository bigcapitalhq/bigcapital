import intl from 'react-intl-universal';

/**
 * Names supported payment methods and keeps other WooCommerce identifiers visible for review.
 */
export function paymentMethodLabel(method: string): string {
  if (method === 'cod') return intl.get('sales_channels.cash_on_delivery');
  if (method === 'woocommerce_payments') return 'WooPayments';
  return method || '—';
}
