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
import { organizationKeys } from '../organization/query-keys';
import { paymentReceivesKeys } from '../payment-receives/query-keys';
import { salesChannelRegistersKey } from './query-keys';
import type {
  ApiFetcher,
  components,
  OpForPath,
  OpQueryParams,
} from '@bigcapital/sdk-ts';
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
export type ChannelRecord = components['schemas']['ChannelRecordDto'];
type ChannelRecords = components['schemas']['SalesChannelRecordsDto'];
const recordsPath = '/api/sales-channels/woocommerce/records';
export type ChannelRecordsParams = Omit<
  OpQueryParams<OpForPath<typeof recordsPath, 'get'>>,
  'channelId' | 'selectableOnly'
>;
export type ChannelRefund = NonNullable<ChannelRecord['refunds']>[number];
export type ChannelMappings = NonNullable<SalesChannel['mappings']>;
export type ChannelBulkAction = components['schemas']['ChannelBulkActionDto'];

type RecordCommand =
  | { action: 'post' | 'undo' | 'exclude' | 'restore' | 'syncRefunds' }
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

/**
 * Sends a single versioned command to the authenticated workspace.
 */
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

/**
 * Detect sales posted, undone or reposted between register reads, including from another tab.
 */
function postingChanges(data: ChannelRecords, previous: ChannelRecords) {
  const prior = new Map<number, ChannelRecord>();
  for (const record of previous.data) {
    if (record.status === 'posted') prior.set(record.id, record);
  }
  let posted = false;
  let reversed = false;
  for (const record of data.data) {
    // Durable register IDs distinguish new postings from already imported sales.
    const original = prior.get(record.id);
    prior.delete(record.id);
    if (!original) {
      if (record.status === 'posted') posted = true;
    } else if (
      record.status !== 'posted' ||
      original.invoiceId !== record.invoiceId ||
      original.paymentId !== record.paymentId
    ) {
      reversed = true;
    }
  }
  // Undoing a sale can remove it from the current filtered page entirely.
  return { posted, reversed: reversed || prior.size > 0 };
}

/**
 * Detects newly linked credits and payments without refreshing ledgers on every poll.
 */
function hasNewRefunds(data: ChannelRecords, previous: ChannelRecords) {
  const links = new Map<number, number | undefined>();
  for (const record of previous.data) {
    for (const refund of record.refunds ?? []) {
      if (refund.creditNoteId)
        links.set(refund.creditNoteId, refund.refundPaymentId);
    }
  }
  for (const record of data.data) {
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

/**
 * Scopes the directory and its registers to the current organization and provider.
 */
function useChannelKeys() {
  const scope = [useAuthOrganizationId(), 'woocommerce'] as const;
  /** Group every page and filter under the same store for invalidation. */
  const register = (channelId: number) =>
    [...salesChannelRegistersKey, ...scope, channelId] as const;
  return {
    connections: ['sales-channels', ...scope, 'connections'] as const,
    register,
    /**
     * Keep page reads independent from the store settings and connection status.
     */
    records: (channelId: number) =>
      [...register(channelId), 'records'] as const,
    /** Read mapping suggestions only when the dialog is open. */
    options: (channelId: number) =>
      [...register(channelId), 'mapping-options'] as const,
  };
}

/**
 * Loads only public connection summaries and approval readiness.
 */
export function useConnections() {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const keys = useChannelKeys();
  return useQuery({
    queryKey: keys.connections,
    retry: false,
    /**
     * Read the directory without fetching any order data.
     */
    async queryFn({ signal }): Promise<Connections> {
      const { data } = await api
        .path('/api/sales-channels/woocommerce/connections')
        .method('get')
        .create()({}, { signal });
      return data;
    },
  });
}

/**
 * Refresh sales, returns and stock after posting changes even if tracking was disabled later.
 */
function refreshDocuments(
  queryClient: QueryClient,
  data: SalesChannel,
  { posted = false, reversed = false, refunded = false, synced = false },
) {
  // Automatic postings and refund imports may affect orders outside the visible page.
  const salesChanged = posted || reversed || (synced && data.autoPostEnabled);
  if (reversed || (data.productTrackingEnabled && (salesChanged || synced)))
    void queryClient.invalidateQueries({ queryKey: itemsKeys.all() });
  if (reversed || (data.productTrackingEnabled && salesChanged)) {
    for (const key of [
      itemsKeys.detail(null),
      itemsKeys.associatedInvoices(null),
      itemsKeys.warehousesLocation(null),
      itemsKeys.inventoryCost(),
    ]) {
      void queryClient.invalidateQueries({ queryKey: key.slice(0, 1) });
    }
  }
  if (!salesChanged && !refunded && !synced) return;
  for (const key of [
    invoicesKeys.all(),
    invoicesKeys.detail(null).slice(0, 1),
    invoicesKeys.paymentTransactions(null).slice(0, 1),
    paymentReceivesKeys.all(),
    paymentReceivesKeys.detail(null).slice(0, 1),
    paymentReceivesKeys.editPage(null).slice(0, 1),
    creditNotesKeys.all(),
    creditNotesKeys.detail(null).slice(0, 1),
    creditNotesKeys.refund(null).slice(0, 1),
    creditNotesKeys.refundTransaction(null).slice(0, 1),
    creditNotesKeys.reconcile(null).slice(0, 1),
    creditNotesKeys.reconciles(null).slice(0, 1),
    accountsKeys.all(),
    accountsKeys.detail(null).slice(0, 1),
    accountsKeys.transactions(null).slice(0, 1),
    customersKeys.all(),
    customersKeys.detail(null).slice(0, 1),
    cashflowAccountsKeys.all(),
    cashflowAccountsKeys.transactions().slice(0, 1),
    cashflowAccountsKeys.transactionsInfinity().slice(0, 1),
    financialReportsKeys.all(),
    financialReportsKeys.transactionsByReference().slice(0, 1),
    organizationKeys.mutateAbilities(),
  ]) {
    void queryClient.invalidateQueries({ queryKey: key });
  }
}

/**
 * Caches the selected connection and pauses background reads during review.
 */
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
    /**
     * Pick up server-side syncs from Bigcapital without triggering another store sync.
     */
    refetchInterval: ({ state }) =>
      canRefresh && state.data?.status === 'connected' && state.data.configured
        ? 30_000
        : false,
    /**
     * Loads current connector settings without requesting any order data.
     */
    async queryFn({ signal }): Promise<SalesChannel> {
      const get = api
        .path('/api/sales-channels/woocommerce')
        .method('get')
        .create();
      const { data } = await get({ channelId }, { signal });
      if (data.id !== channelId)
        throw new Error('Unexpected store connection.');
      const previous = queryClient.getQueryData<SalesChannel>(queryKey);
      if (!signal.aborted && data.lastSyncAt !== previous?.lastSyncAt)
        refreshDocuments(queryClient, data, { synced: true });
      return data;
    },
  });
}

/** Caches and polls only the visible page of the selected store's register. */
export function useSalesChannelRecords(
  channelId: number,
  params: ChannelRecordsParams,
  canRefresh: boolean,
) {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const keys = useChannelKeys();
  const queryKey = [...keys.records(channelId), params] as const;
  const get = api.path(recordsPath).method('get').create();
  const query = useQuery({
    queryKey,
    // Fetch current revisions on return instead of retaining every page and search.
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: canRefresh,
    refetchInterval: canRefresh ? 30_000 : false,
    refetchIntervalInBackground: false,
    /** Compare the same page across refreshes so navigation does not invalidate ledgers. */
    async queryFn({ signal }): Promise<ChannelRecords> {
      const { data } = await get({ channelId, ...params }, { signal });
      const previous = queryClient.getQueryData<ChannelRecords>(queryKey);
      const channel = queryClient.getQueryData<SalesChannel>(
        keys.register(channelId),
      );
      if (!signal.aborted && channel && previous)
        refreshDocuments(queryClient, channel, {
          ...postingChanges(data, previous),
          refunded: hasNewRefunds(data, previous),
        });
      return data;
    },
  });

  /** Fetch at most the bulk action limit, using the total to detect a larger selection. */
  async function fetchSelectable(): Promise<ChannelRecords> {
    const { data } = await get({
      channelId,
      ...params,
      page: 1,
      pageSize: 100,
      selectableOnly: true,
    });
    return data;
  }

  return { ...query, fetchSelectable };
}

/** Loads observed tax IDs and payment methods independently of the visible register page. */
export function useChannelMappingOptions(channelId: number | undefined) {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const keys = useChannelKeys();
  return useQuery({
    queryKey: keys.options(channelId ?? 0),
    enabled: !!channelId,
    // Keep choices stable during edits and discover new IDs on the next open.
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    /** Request only the identifiers used by the mappings dialog. */
    async queryFn({ signal }) {
      const { data } = await api
        .path('/api/sales-channels/woocommerce/mapping-options')
        .method('get')
        .create()({ channelId }, { signal });
      return data;
    },
  });
}

/**
 * Keeps secrets out of the mutation cache and writes responses to the exact affected register.
 */
export function useChannelCommands() {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const keys = useChannelKeys();
  const [activeAction, setActiveAction] = useState<
    ChannelAction['type'] | null
  >(null);
  const pending = useRef(false);
  /**
   * Serializes actions and refreshes the affected records after connection or posting.
   */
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
      const command = action.type === 'record' ? action.action : undefined;
      refreshDocuments(queryClient, data, {
        synced: action.type === 'sync',
        posted: command === 'post',
        reversed: command === 'undo',
        refunded: command === 'syncRefunds' || command === 'confirmRefund',
      });
      queryClient.setQueryData(queryKey, data);
      await queryClient.invalidateQueries({ queryKey: keys.records(data.id) });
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
