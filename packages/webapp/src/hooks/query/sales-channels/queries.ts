import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { accountsKeys } from '../accounts/query-keys';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { customersKeys } from '../customers/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { invoicesKeys } from '../invoices/query-keys';
import { paymentReceivesKeys } from '../payment-receives/query-keys';
import { startAuthorization } from './authorization';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';
import type { ApiResponse } from 'openapi-typescript-fetch';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

export type SalesChannel = components['schemas']['SalesChannelDto'];
export type ChannelRecord = SalesChannel['records'][number];
export type ChannelMappings = NonNullable<SalesChannel['mappings']>;

export type ChannelAction =
  | { type: 'authorize'; version: number; storeUrl: string; name: string }
  | { type: 'finish'; flowId: string; verifier: string; approved: boolean }
  | {
      type: 'connect';
      version: number;
      storeUrl: string;
      name: string;
      consumerKey: string;
      consumerSecret: string;
    }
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
  action: Exclude<ChannelAction, { type: 'authorize' }>,
): Promise<ApiResponse<SalesChannel>> {
  switch (action.type) {
    case 'finish':
      return api
        .path('/api/sales-channels/woocommerce/authorize/finish')
        .method('post')
        .create()({
        flowId: action.flowId,
        verifier: action.verifier,
        approved: action.approved,
      });
    case 'connect': {
      const { name, version, storeUrl, consumerKey, consumerSecret } = action;
      return api
        .path('/api/sales-channels/woocommerce/connect')
        .method('post')
        .create()({
        name,
        version,
        storeUrl,
        consumerKey,
        consumerSecret,
      });
    }
    case 'preview':
      return api
        .path('/api/sales-channels/woocommerce/preview')
        .method('post')
        .create()({
        fromDate: action.fromDate,
        toDate: action.toDate,
      });
    case 'mappings':
      return api
        .path('/api/sales-channels/woocommerce/mappings')
        .method('put')
        .create()(action.values);
    case 'status':
      return api
        .path('/api/sales-channels/woocommerce/status')
        .method('post')
        .create()({
        version: action.version,
        status: action.status,
      });
    case 'record':
      return api
        .path('/api/sales-channels/woocommerce/records/{id}/action')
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
export function useSalesChannel() {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const queryKey = [
    'sales-channels',
    useAuthOrganizationId(),
    'woocommerce',
  ] as const;
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const channel = useQuery({
    queryKey,
    retry: false,
    /** Loads the latest visible register without creating a new preview. */
    async queryFn({ signal }): Promise<SalesChannel> {
      const get = api
        .path('/api/sales-channels/woocommerce')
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
      if (action.type === 'authorize') {
        const { storeUrl, name, version } = action;
        await startAuthorization(api, { storeUrl, name, version });
        return true;
      }
      const { data } = await sendAction(api, action);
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
