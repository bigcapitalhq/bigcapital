import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { accountsKeys } from '../accounts/query-keys';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { creditNotesKeys } from '../credit-note/query-keys';
import { customersKeys } from '../customers/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { invoicesKeys } from '../invoices/query-keys';
import { paymentReceivesKeys } from '../payment-receives/query-keys';
import type { ApiFetcher, components } from '@bigcapital/sdk-ts';
import type { ApiResponse } from 'openapi-typescript-fetch';
import {
  connectWooCommerce,
  type WooCommerceConnectionAction,
} from '@/ee/sales-channels/woocommerce/connection';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { useApiFetcher } from '@/hooks/useRequest';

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
  | {
      type: 'preferences';
      version: number;
      stockSyncEnabled: boolean;
      transactionStartDate?: string;
    }
  | {
      type: 'status';
      version: number;
      status: 'connected' | 'paused' | 'disconnected';
    }
  | ({
      type: 'record';
      id: number;
      revision: string;
    } & RecordCommand);

/** Sends a single versioned command to the authenticated workspace. */
function sendAction(
  api: ApiFetcher,
  action: ChannelAction,
): Promise<ApiResponse<SalesChannel> | void> {
  switch (action.type) {
    case 'authorize':
    case 'finish':
      return connectWooCommerce(api, action);
    case 'sync':
      return api
        .path('/api/sales-channels/woocommerce/sync')
        .method('post')
        .create()({});
    case 'mappings':
      return api
        .path('/api/sales-channels/woocommerce/mappings')
        .method('put')
        .create()(action.values);
    case 'preferences':
      return api
        .path('/api/sales-channels/woocommerce/preferences')
        .method('put')
        .create()({
        version: action.version,
        stockSyncEnabled: action.stockSyncEnabled,
        transactionStartDate: action.transactionStartDate,
      });
    case 'status':
      return api
        .path('/api/sales-channels/woocommerce/status')
        .method('post')
        .create()({
        version: action.version,
        status: action.status,
      });
    case 'bulk':
      return api
        .path('/api/sales-channels/woocommerce/records/bulk-action')
        .method('post')
        .create()({ action: action.action, records: action.records });
    case 'record':
      return api
        .path('/api/sales-channels/woocommerce/records/{id}/action')
        .method('post')
        .create()({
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

/** Caches the organization’s register, keeps secrets out of the mutation cache and pauses background reads during review. */
export function useSalesChannel({ dialogOpen }: { dialogOpen: boolean }) {
  const api = useApiFetcher({ enableCamelCaseTransform: true });
  const queryClient = useQueryClient();
  const queryKey = [
    'sales-channels',
    useAuthOrganizationId(),
    'woocommerce',
  ] as const;
  const [activeAction, setActiveAction] = useState<
    ChannelAction['type'] | null
  >(null);
  const pending = useRef(false);
  const canRefresh = !dialogOpen && !activeAction;

  /** Refreshes native ledgers after an approval or subsequent refund sync. */
  function refreshDocuments(data: SalesChannel, posted = false) {
    if (
      !posted &&
      !hasNewRefunds(data, queryClient.getQueryData<SalesChannel>(queryKey))
    )
      return;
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

  const channel = useQuery<SalesChannel>({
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
      const { data } = await get({}, { signal });
      if (!signal.aborted) refreshDocuments(data);
      return data;
    },
  });

  /** Serializes user actions and refreshes native sales data after posting. */
  async function update(action: ChannelAction) {
    if (pending.current) return false;
    pending.current = true;
    setActiveAction(action.type);
    try {
      const response = await sendAction(api, action);
      if (!response) return true;
      const { data } = response;
      await queryClient.cancelQueries({ queryKey });
      refreshDocuments(
        data,
        action.type === 'record' && action.action === 'post',
      );
      queryClient.setQueryData(queryKey, data);
      return true;
    } finally {
      pending.current = false;
      setActiveAction(null);
    }
  }

  return {
    channel,
    update,
    busy: activeAction !== null,
    syncingOrders: activeAction === 'sync',
    finishingAuthorization: activeAction === 'finish',
  };
}
