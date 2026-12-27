import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { accountsKeys } from '../accounts/query-keys';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { creditNotesKeys } from '../credit-note/query-keys';
import { customersKeys } from '../customers/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { invoicesKeys } from '../invoices/query-keys';
import { itemsKeys } from '../items/query-keys';
import { paymentReceivesKeys } from '../payment-receives/query-keys';
import { salesChannelRegistersKey } from './query-keys';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';
import type { ApiResponse } from 'openapi-typescript-fetch';
import {
  connectWooCommerce,
  type WooCommerceConnectionAction,
} from '@/ee/sales-channels/woocommerce/connection';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

export type Connections = components['schemas']['SalesChannelConnectionsDto'];
export type Connection = Connections['connections'][number];
export type SalesChannel = components['schemas']['SalesChannelDto'];
export type ChannelRecord = SalesChannel['records'][number];
export type ChannelRefund = NonNullable<ChannelRecord['refunds']>[number];
export type ChannelMappings = NonNullable<SalesChannel['mappings']>;
export type ChannelBulkAction = components['schemas']['ChannelBulkActionDto'];

type RecordCommand =
  | { action: 'post' | 'exclude' | 'restore' | 'syncRefunds' }
  | { action: 'confirmRefund'; refundId: string; refundDate: string };

export type ChannelAction =
  | WooCommerceConnectionAction
  | { type: 'sync' }
  | ({ type: 'bulk' } & ChannelBulkAction)
  | { type: 'mappings'; values: ChannelMappings }
  | ({
      type: 'preferences';
    } & components['schemas']['WooCommercePreferencesDto'])
  | ({ type: 'status' } & components['schemas']['ChannelStatusDto'])
  | ({
      type: 'record';
      id: number;
      revision: string;
    } & RecordCommand);

/** Sends a single versioned command to the authenticated workspace. */
function sendAction(
  api: ApiFetcher,
  action: ChannelAction,
  channelId?: number,
): Promise<ApiResponse<SalesChannel> | void> {
  if (action.type === 'authorize' || action.type === 'finish')
    return connectWooCommerce(api, action);
  if (!channelId) throw new Error('Missing store connection.');
  switch (action.type) {
    case 'sync':
      return api
        .path('/api/sales-channels/woocommerce/sync')
        .method('post')
        .create()({ channelId });
    case 'mappings':
      return api
        .path('/api/sales-channels/woocommerce/mappings')
        .method('put')
        .create()({ ...action.values, channelId });
    case 'preferences':
      return api
        .path('/api/sales-channels/woocommerce/preferences')
        .method('put')
        .create()({
        channelId,
        version: action.version,
        autoPostEnabled: action.autoPostEnabled,
        productTrackingEnabled: action.productTrackingEnabled,
        customerTrackingEnabled: action.customerTrackingEnabled,
        stockSyncEnabled: action.stockSyncEnabled,
        transactionStartDate: action.transactionStartDate,
      });
    case 'status':
      return api
        .path('/api/sales-channels/woocommerce/status')
        .method('post')
        .create()({
        channelId,
        version: action.version,
        status: action.status,
      });
    case 'bulk':
      return api
        .path('/api/sales-channels/woocommerce/records/bulk-action')
        .method('post')
        .create()({
        channelId,
        action: action.action,
        records: action.records,
      });
    case 'record':
      return api
        .path('/api/sales-channels/woocommerce/records/{id}/action')
        .method('post')
        .create()({
        channelId,
        id: action.id,
        revision: action.revision,
        action: action.action,
        confirmed: action.action !== 'exclude' && action.action !== 'restore',
        ...(action.action === 'confirmRefund' && {
          refundId: action.refundId,
          refundDate: action.refundDate,
        }),
      });
  }
}

/** Detects sales posted by the sync worker or another command between register reads. */
function hasNewSales(data: SalesChannel, previous?: SalesChannel) {
  const posted = new Set<number>();
  for (const record of previous?.records ?? []) {
    if (record.status === 'posted') posted.add(record.id);
  }
  return data.records.some(
    /** Durable register IDs distinguish new postings from already imported sales. */
    (record) => record.status === 'posted' && !posted.has(record.id),
  );
}

/** Detects newly linked credits and payments without refreshing ledgers on every poll. */
function hasNewRefunds(data: SalesChannel, previous?: SalesChannel) {
  const links = new Map<number, number | undefined>();
  for (const record of previous?.records ?? []) {
    for (const refund of record.refunds ?? []) {
      if (refund.creditNoteId)
        links.set(refund.creditNoteId, refund.refundPaymentId);
    }
  }
  for (const record of data.records) {
    for (const { creditNoteId, refundPaymentId } of record.refunds ?? []) {
      if (
        creditNoteId &&
        (!links.has(creditNoteId) ||
          links.get(creditNoteId) !== refundPaymentId)
      )
        return true;
    }
  }
  return false;
}

/** Scopes the directory and its registers to the current organization and provider. */
function useChannelKeys() {
  const scope = [useAuthOrganizationId(), 'woocommerce'] as const;
  return {
    connections: ['sales-channels', ...scope, 'connections'] as const,
    /** Keeps every register independent, including paused and disconnected stores. */
    register: (channelId: number) =>
      [...salesChannelRegistersKey, ...scope, channelId] as const,
  };
}

/** Loads only public connection summaries and approval readiness. */
export function useConnections() {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const keys = useChannelKeys();
  return useQuery({
    queryKey: keys.connections,
    retry: false,
    /** Read the directory without fetching any order data. */
    async queryFn({ signal }): Promise<Connections> {
      const { data } = await api
        .path('/api/sales-channels/woocommerce/connections')
        .method('get')
        .create()({}, { signal });
      return data;
    },
  });
}

/** Refreshes tracked items and customers on sync, inventory on sale, and ledgers on posting or refund. */
function refreshDocuments(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  data: SalesChannel,
  manuallyPosted = false,
) {
  const previous = queryClient.getQueryData<SalesChannel>(queryKey);
  const posted = manuallyPosted || hasNewSales(data, previous);
  const synced = data.lastSyncAt !== previous?.lastSyncAt;
  if (data.productTrackingEnabled && (posted || synced))
    void queryClient.invalidateQueries({ queryKey: itemsKeys.all() });
  if (data.productTrackingEnabled && posted) {
    void queryClient.invalidateQueries({
      queryKey: itemsKeys.detail(null).slice(0, 1),
    });
    void queryClient.invalidateQueries({
      queryKey: itemsKeys.associatedInvoices(null).slice(0, 1),
    });
  }
  if (!posted && !hasNewRefunds(data, previous)) {
    if (data.customerTrackingEnabled && synced)
      void queryClient.invalidateQueries({ queryKey: customersKeys.all() });
    return;
  }
  for (const key of [
    invoicesKeys.all(),
    paymentReceivesKeys.all(),
    creditNotesKeys.all(),
    creditNotesKeys.detail(null).slice(0, 1),
    creditNotesKeys.refund(null).slice(0, 1),
    creditNotesKeys.refundTransaction(null).slice(0, 1),
    accountsKeys.all(),
    customersKeys.all(),
    cashflowAccountsKeys.all(),
    financialReportsKeys.all(),
  ]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

/** Caches the organization’s register and pauses background reads during review. */
export function useSalesChannel(
  channelId: number | undefined,
  canRefresh: boolean,
) {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const keys = useChannelKeys();
  const queryKey = keys.register(channelId ?? 0);
  return useQuery<SalesChannel>({
    enabled: !!channelId,
    queryKey,
    retry: false,
    refetchOnWindowFocus: canRefresh,
    refetchIntervalInBackground: false,
    /** Pick up server-side syncs from Bigcapital without triggering another store sync. */
    refetchInterval: ({ state }) =>
      canRefresh && state.data?.status === 'connected' && state.data.configured
        ? 30_000
        : false,
    /** Loads the latest visible register without contacting WooCommerce. */
    async queryFn({ signal }): Promise<SalesChannel> {
      const get = api
        .path('/api/sales-channels/woocommerce')
        .method('get')
        .create();
      const { data } = await get({ channelId }, { signal });
      if (data.id !== channelId)
        throw new Error('Unexpected store connection.');
      if (!signal.aborted) refreshDocuments(queryClient, queryKey, data);
      return data;
    },
  });
}

/** Keeps secrets out of the mutation cache and writes responses to the exact affected register. */
export function useChannelCommands() {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const keys = useChannelKeys();
  const [activeAction, setActiveAction] = useState<
    ChannelAction['type'] | null
  >(null);
  const pending = useRef(false);
  /** Serializes actions and refreshes the affected records after connection or posting. */
  async function update(
    action: ChannelAction,
    channelId?: number,
  ): Promise<{ channelId?: number } | undefined> {
    if (pending.current) return;
    pending.current = true;
    setActiveAction(action.type);
    try {
      const response = await sendAction(api, action, channelId);
      if (!response || (action.type === 'finish' && !action.approved))
        return {};
      const { data } = response;
      if (!data.id || (channelId && data.id !== channelId))
        throw new Error('Unexpected store connection.');
      const queryKey = keys.register(data.id);
      await queryClient.cancelQueries({ queryKey });
      refreshDocuments(
        queryClient,
        queryKey,
        data,
        action.type === 'record' && action.action === 'post',
      );
      queryClient.setQueryData(queryKey, data);
      // A directory read started before approval can still be in flight on the first visit.
      if (action.type === 'finish') {
        await queryClient.cancelQueries({ queryKey: keys.connections });
        void queryClient.invalidateQueries({ queryKey: accountsKeys.all() });
        void queryClient.invalidateQueries({ queryKey: customersKeys.all() });
      }
      if (action.type !== 'record' && action.type !== 'bulk')
        await queryClient.invalidateQueries({ queryKey: keys.connections });
      return { channelId: data.id };
    } finally {
      pending.current = false;
      setActiveAction(null);
    }
  }

  return {
    update,
    busy: activeAction !== null,
    syncingOrders: activeAction === 'sync',
    finishingAuthorization: activeAction === 'finish',
  };
}
