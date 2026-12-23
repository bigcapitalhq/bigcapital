import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { accountsKeys } from '../accounts/query-keys';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { customersKeys } from '../customers/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { invoicesKeys } from '../invoices/query-keys';
import { paymentReceivesKeys } from '../payment-receives/query-keys';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';
import type { ApiResponse } from 'openapi-typescript-fetch';
import {
  connectShopify,
  type ShopifyConnectionAction,
} from '@/ee/sales-channels/shopify/connection';
import {
  connectStripe,
  type StripeConnectionAction,
} from '@/ee/sales-channels/stripe/connection';
import {
  connectWooCommerce,
  type WooCommerceConnectionAction,
} from '@/ee/sales-channels/woocommerce/connection';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

export type SalesChannel = components['schemas']['SalesChannelDto'];
export type ChannelProvider = NonNullable<SalesChannel['provider']>;
export type ChannelRecord = SalesChannel['records'][number];
export type ChannelMappings = NonNullable<SalesChannel['mappings']>;

export type ChannelAction =
  | WooCommerceConnectionAction
  | ShopifyConnectionAction
  | StripeConnectionAction
  | { type: 'preview'; fromDate: string; toDate: string }
  | { type: 'mappings'; values: ChannelMappings }
  | {
      type: 'status';
      version: number;
      status: 'connected' | 'paused' | 'disconnected';
    }
  | {
      type: 'record';
      id: number;
      revision: string;
      action: 'post' | 'exclude' | 'restore';
    };

/** Sends a single versioned command to the authenticated workspace. */
function sendAction(
  api: ApiFetcher,
  provider: ChannelProvider,
  action: ChannelAction,
): Promise<ApiResponse<SalesChannel> | void> {
  switch (action.type) {
    case 'pair':
    case 'check':
      return connectShopify(api, action);
    case 'connect':
      if ('restrictedKey' in action) return connectStripe(api, action);
      return 'code' in action
        ? connectShopify(api, action)
        : connectWooCommerce(api, action);
    case 'authorize':
    case 'finish':
      return connectWooCommerce(api, action);
    case 'preview':
      return api
        .path(`/api/sales-channels/${provider}/preview`)
        .method('post')
        .create()({
        fromDate: action.fromDate,
        toDate: action.toDate,
      });
    case 'mappings':
      return api
        .path(`/api/sales-channels/${provider}/mappings`)
        .method('put')
        .create()(action.values);
    case 'status':
      return api
        .path(`/api/sales-channels/${provider}/status`)
        .method('post')
        .create()({
        version: action.version,
        status: action.status,
      });
    case 'record':
      return api
        .path(`/api/sales-channels/${provider}/records/{id}/action`)
        .method('post')
        .create()({
        id: action.id,
        revision: action.revision,
        action: action.action,
        confirmed: action.action === 'post',
      });
  }
}

/** Caches the organization’s register and keeps store secrets out of the mutation cache. */
export function useSalesChannel(provider: ChannelProvider) {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const queryKey = [
    'sales-channels',
    useAuthOrganizationId(),
    provider,
  ] as const;
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const channel = useQuery({
    queryKey,
    retry: false,
    /** Loads the latest visible register without creating a new preview. */
    async queryFn({ signal }): Promise<SalesChannel> {
      const get = api
        .path(`/api/sales-channels/${provider}`)
        .method('get')
        .create();
      const { data } = await get({}, { signal });
      return data;
    },
  });

  /** Serializes user actions and refreshes native sales data after posting. */
  async function update(action: ChannelAction) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    try {
      const response = await sendAction(api, provider, action);
      if (!response) return true;
      const { data } = response;
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData(queryKey, data);
      if (action.type === 'record' && action.action === 'post') {
        for (const key of [
          invoicesKeys.all(),
          paymentReceivesKeys.all(),
          accountsKeys.all(),
          customersKeys.all(),
          cashflowAccountsKeys.all(),
          financialReportsKeys.all(),
        ]) {
          void queryClient.invalidateQueries({ queryKey: key });
        }
      }
      return true;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return { channel, update, busy };
}
