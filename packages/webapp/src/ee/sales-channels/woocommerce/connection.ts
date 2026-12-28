import { startAuthorization } from './authorization';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';

export type WooCommerceConnectionAction =
  | ({ type: 'authorize' } & components['schemas']['AuthorizeWooCommerceDto'])
  | ({ type: 'finish' } & components['schemas']['FinishWooCommerceDto']);

/**
 * Starts or completes the store approval through the WooCommerce endpoints.
 */
export function connectWooCommerce(
  api: ApiFetcher,
  action: WooCommerceConnectionAction,
) {
  switch (action.type) {
    case 'authorize': {
      const { storeUrl, name, version, channelId } = action;
      return startAuthorization(api, { storeUrl, name, version, channelId });
    }
    case 'finish': {
      const { flowId, verifier, approved } = action;
      return api
        .path('/api/sales-channels/woocommerce/authorize/finish')
        .method('post')
        .create()({ flowId, verifier, approved });
    }
  }
}
