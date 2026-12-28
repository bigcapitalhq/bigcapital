import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * Accepts full WooCommerce order payloads without raising the limit on other API requests.
 */
export function useWooCommerceWebhookBody(
  app: NestExpressApplication,
  prefix: string,
) {
  const path = prefix + '/sales-channels/woocommerce/webhooks/';
  app.useBodyParser('raw', {
    limit: '5mb',
    inflate: false,
    /**
     * Preserve the signed bytes and defer JSON parsing until after signature verification.
     */
    type(request) {
      return request.method === 'POST' && request.url?.startsWith(path);
    },
  });
}
