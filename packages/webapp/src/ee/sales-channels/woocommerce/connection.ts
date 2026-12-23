import { startAuthorization } from './authorization';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';

export type WooCommerceConnectionAction =
  | ({ type: 'authorize' } & components['schemas']['AuthorizeWooCommerceDto'])
  | ({ type: 'finish' } & components['schemas']['FinishWooCommerceDto'])
  | ({ type: 'connect' } & components['schemas']['ConnectWooCommerceDto']);

/** Exchanges approval details or manual keys only with the WooCommerce endpoints. */
export function connectWooCommerce(
  api: ApiFetcher,
  action: WooCommerceConnectionAction,
) {
  switch (action.type) {
    case 'authorize': {
      const { storeUrl, name, version } = action;
      return startAuthorization(api, { storeUrl, name, version });
    }
    case 'finish': {
      const { flowId, verifier, approved } = action;
      return api
        .path('/api/sales-channels/woocommerce/authorize/finish')
        .method('post')
        .create()({ flowId, verifier, approved });
    }
    case 'connect': {
      const { name, version, storeUrl, consumerKey, consumerSecret } = action;
      return api
        .path('/api/sales-channels/woocommerce/connect')
        .method('post')
        .create()({ name, version, storeUrl, consumerKey, consumerSecret });
    }
  }
}
