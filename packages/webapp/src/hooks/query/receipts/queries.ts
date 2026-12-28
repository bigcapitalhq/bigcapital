import {
  fetchSaleReceipts,
  fetchSaleReceipt,
  createSaleReceipt,
  editSaleReceipt,
  deleteSaleReceipt,
  bulkDeleteSaleReceipts,
  validateBulkDeleteSaleReceipts,
  closeSaleReceipt,
  fetchSaleReceiptMail,
  sendSaleReceiptMail,
  fetchSaleReceiptState,
  fetchSaleReceiptHtmlContent,
  fetchSaleReceiptPdf,
  notifySaleReceiptBySms,
  fetchSaleReceiptSmsDetails,
} from '@bigcapital/sdk-ts';
import {
  useQueryClient,
  useMutation,
  useQuery,
  UseQueryResult,
  UseQueryOptions,
  UseMutationOptions,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { usePdfDocument } from '../../useRequestPdf';
import { accountsKeys } from '../accounts/query-keys';
import { mailDraftQueryOptions } from '../base';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { itemsKeys } from '../items/query-keys';
import { organizationKeys } from '../organization/query-keys';
import { settingsKeys } from '../settings/query-keys';
import { receiptsKeys } from './query-keys';
import type {
  SaleReceiptsListResponse,
  SaleReceipt,
  CreateSaleReceiptBody,
  EditSaleReceiptBody,
  ValidateBulkDeleteReceiptsResponse,
  SaleReceiptStateResponse,
  SaleReceiptMailResponse,
  SaleReceiptSendMailBody,
  SaleReceiptHtmlContentResponse,
  GetSaleReceiptsQuery,
  BulkDeleteReceiptsBody,
  SaleReceiptSmsDetailsResponse,
} from '@bigcapital/sdk-ts';

function commonInvalidateQueries(
  queryClient: ReturnType<typeof useQueryClient>,
) {
  queryClient.invalidateQueries({ queryKey: receiptsKeys.all() });
  queryClient.invalidateQueries({ queryKey: itemsKeys.all() });
  queryClient.invalidateQueries({ queryKey: accountsKeys.all() });
  queryClient.invalidateQueries({ queryKey: financialReportsKeys.all() });
  queryClient.invalidateQueries({
    queryKey: financialReportsKeys.transactionsByReference().slice(0, 1),
  });
  queryClient.invalidateQueries({
    queryKey: cashflowAccountsKeys.transactions().slice(0, 1),
  });
  queryClient.invalidateQueries({
    queryKey: cashflowAccountsKeys.transactionsInfinity().slice(0, 1),
  });
  queryClient.invalidateQueries({
    queryKey: itemsKeys.associatedReceipts(null).slice(0, 1),
  });
  queryClient.invalidateQueries({
    queryKey: itemsKeys.warehousesLocation(null).slice(0, 1),
  });
  queryClient.invalidateQueries({ queryKey: settingsKeys.receipts() });
  queryClient.invalidateQueries({
    queryKey: organizationKeys.mutateAbilities(),
  });
}

export function useCreateReceipt(
  props?: UseMutationOptions<void, Error, CreateSaleReceiptBody>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (values: CreateSaleReceiptBody) =>
      createSaleReceipt(fetcher, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useEditReceipt(
  props?: UseMutationOptions<void, Error, [number, EditSaleReceiptBody]>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, EditSaleReceiptBody]) =>
      editSaleReceipt(fetcher, id, values),
    onSuccess: (_data, [id]) => {
      queryClient.invalidateQueries({ queryKey: receiptsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useDeleteReceipt(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => deleteSaleReceipt(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: receiptsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useBulkDeleteReceipts(
  props?: UseMutationOptions<void, Error, BulkDeleteReceiptsBody>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ({ ids, skipUndeletable = false }: BulkDeleteReceiptsBody) =>
      bulkDeleteSaleReceipts(fetcher, { ids, skipUndeletable }),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

export function useValidateBulkDeleteReceipts(
  props?: UseMutationOptions<
    ValidateBulkDeleteReceiptsResponse,
    Error,
    number[]
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: (ids: number[]) => validateBulkDeleteSaleReceipts(fetcher, ids),
  });
}

export function useCloseReceipt(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => closeSaleReceipt(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: receiptsKeys.detail(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useReceipts(
  query?: GetSaleReceiptsQuery,
  props?: Omit<
    UseQueryOptions<SaleReceiptsListResponse, Error, SaleReceiptsListResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: receiptsKeys.list(query),
    queryFn: () => fetchSaleReceipts(fetcher, query),
  });
}

export function useReceipt(
  id: number | null | undefined,
  props?: Omit<UseQueryOptions<SaleReceipt>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: receiptsKeys.detail(id),
    queryFn: () => fetchSaleReceipt(fetcher, id as number),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function usePdfReceipt(receiptId: number) {
  const fetcher = useApiFetcher();
  return usePdfDocument(() => fetchSaleReceiptPdf(fetcher, receiptId));
}

export function useRefreshReceipts() {
  const queryClient = useQueryClient();

  return {
    refresh: () => {
      queryClient.invalidateQueries({ queryKey: receiptsKeys.all() });
    },
  };
}

export function useCreateNotifyReceiptBySMS(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => notifySaleReceiptBySms(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: receiptsKeys.notifyBySms(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useReceiptSMSDetail(
  receiptId: number | null | undefined,
  props?: Omit<
    UseQueryOptions<SaleReceiptSmsDetailsResponse, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...props,
    queryKey: receiptsKeys.smsDetail(receiptId),
    queryFn: () => fetchSaleReceiptSmsDetails(fetcher, receiptId!),
    enabled: receiptId != null && (props?.enabled ?? true),
  });
}

export function useSendSaleReceiptMail(
  props?: UseMutationOptions<void, Error, [number, SaleReceiptSendMailBody]>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, SaleReceiptSendMailBody]) =>
      sendSaleReceiptMail(fetcher, id, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

/**
 * Loads sender options and defaults for each new sales receipt email draft.
 */
export function useSaleReceiptMailState(
  receiptId: number,
  props?: UseQueryOptions<SaleReceiptMailResponse, Error>,
): UseQueryResult<SaleReceiptMailResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...mailDraftQueryOptions,
    ...props,
    queryKey: receiptsKeys.mailOptions(receiptId),
    queryFn: () => fetchSaleReceiptMail(fetcher, receiptId),
  });
}

export function useGetReceiptState(
  options?: UseQueryOptions<SaleReceiptStateResponse, Error>,
): UseQueryResult<SaleReceiptStateResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: receiptsKeys.state(),
    queryFn: () => fetchSaleReceiptState(fetcher),
  });
}

export function useGetSaleReceiptHtml(
  receiptId: number,
  options?: UseQueryOptions<SaleReceiptHtmlContentResponse, Error>,
): UseQueryResult<SaleReceiptHtmlContentResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: receiptsKeys.html(receiptId),
    queryFn: () => fetchSaleReceiptHtmlContent(fetcher, receiptId),
  });
}
