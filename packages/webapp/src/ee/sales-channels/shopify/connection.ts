import type { ApiFetcher, components } from '@bigcapital/sdk-ts';

export type ShopifyConnectionAction =
  | { type: 'pair'; version: number; showCode: (code: string) => void }
  | ({
      type: 'check';
      showShop: (shop: string) => void;
    } & components['schemas']['ConnectShopifyDto'])
  | ({ type: 'connect' } & components['schemas']['ConnectShopifyDto']);

/** Keeps pairing responses inside the dialog until the user confirms the verified store. */
export async function connectShopify(
  api: ApiFetcher,
  action: ShopifyConnectionAction,
) {
  switch (action.type) {
    case 'pair': {
      const { data } = await api
        .path('/api/sales-channels/shopify/pair')
        .method('post')
        .create()({ version: action.version });
      action.showCode(data.code);
      return;
    }
    case 'check': {
      const { data } = await api
        .path('/api/sales-channels/shopify/pair/check')
        .method('post')
        .create()({ code: action.code, version: action.version });
      action.showShop(data.shop);
      return;
    }
    case 'connect':
      return api
        .path('/api/sales-channels/shopify/connect')
        .method('post')
        .create()({ code: action.code, version: action.version });
  }
}
