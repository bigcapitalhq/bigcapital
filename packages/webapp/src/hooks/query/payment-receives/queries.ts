import {
  fetchPaymentsReceived,
  fetchPaymentReceived,
  createPaymentReceived,
  editPaymentReceived,
  deletePaymentReceived,
  bulkDeletePaymentsReceived,
  validateBulkDeletePaymentsReceived,
  fetchPaymentReceiveEditPage,
  fetchPaymentReceiveMail,
  sendPaymentReceiveMail,
  fetchPaymentReceivedState,
  fetchPaymentReceiveHtmlContent,
  notifyPaymentReceiveBySms,
  fetchPaymentReceiveSmsDetails,
  fetchPaymentReceivedPdf,
} from '@bigcapital/sdk-ts';
import {
  useMutation,
  useQueryClient,
  useQuery,
  UseQueryOptions,
  UseQueryResult,
  UseMutationOptions,
  UseMutationResult,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { usePdfDocument } from '../../useRequestPdf';
import { accountsKeys } from '../accounts/query-keys';
import { mailDraftQueryOptions } from '../base';
import { cashflowAccountsKeys } from '../cashflow-accounts/query-keys';
import { creditNotesKeys } from '../credit-note/query-keys';
import { customersKeys } from '../customers/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { invoicesKeys } from '../invoices/query-keys';
import { salesChannelRegistersKey } from '../sales-channels/query-keys';
import { settingsKeys } from '../settings/query-keys';
import { paymentReceivesKeys } from './query-keys';
import type {
  PaymentsReceivedListResponse,
  PaymentReceived,
  CreatePaymentReceivedBody,
  EditPaymentReceivedBody,
  BulkDeletePaymentsReceivedBody,
  ValidateBulkDeletePaymentsReceivedResponse,
  PaymentReceivedStateResponse,
  PaymentReceivedHtmlContentResponse,
  PaymentReceiveEditPageResponse,
  PaymentReceiveMailStateResponse,
  SendPaymentReceiveMailBody,
  SendPaymentReceiveMailResponse,
  PaymentReceiveSmsDetailsResponse,
} from '@bigcapital/sdk-ts';
import { useIdempotentMutationFn } from '@/hooks/useIdempotentMutationFn';
import { saveInvoke } from '@/utils';

const commonInvalidateQueries = (client: ReturnType<typeof useQueryClient>) => {
  client.invalidateQueries({ queryKey: paymentReceivesKeys.all() });
  client.invalidateQueries({
    queryKey: paymentReceivesKeys.editPage(null).slice(0, 1),
  });
  client.invalidateQueries({ queryKey: invoicesKeys.all() });
  client.invalidateQueries({ queryKey: accountsKeys.all() });
  client.invalidateQueries({ queryKey: financialReportsKeys.all() });
  client.invalidateQueries({
    queryKey: financialReportsKeys.transactionsByReference().slice(0, 1),
  });
  client.invalidateQueries({ queryKey: customersKeys.all() });
  client.invalidateQueries({
    queryKey: cashflowAccountsKeys.transactions().slice(0, 1),
  });
  client.invalidateQueries({
    queryKey: cashflowAccountsKeys.transactionsInfinity().slice(0, 1),
  });
  client.invalidateQueries({ queryKey: creditNotesKeys.all() });
  client.invalidateQueries({
    queryKey: creditNotesKeys.reconcile(null).slice(0, 1),
  });
  client.invalidateQueries({
    queryKey: invoicesKeys.paymentTransactions(null).slice(0, 1),
  });
};

export function usePaymentReceives(
  query?: Record<string, unknown>,
  props?: Omit<
    UseQueryOptions<PaymentsReceivedListResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    placeholderData: (previousData) => previousData,
    ...props,
    queryKey: paymentReceivesKeys.list(query),
    queryFn: () => fetchPaymentsReceived(fetcher, query),
  });
}

export function useCreatePaymentReceive(
  props?: UseMutationOptions<void, Error, CreatePaymentReceivedBody>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();
  const mutationFn = useIdempotentMutationFn(
    (values: CreatePaymentReceivedBody, idempotencyKey) =>
      createPaymentReceived(fetcher, values, idempotencyKey),
  );

  return useMutation({
    ...props,
    mutationFn,
    onSuccess: (data, _values) => {
      commonInvalidateQueries(client);
      client.invalidateQueries({ queryKey: settingsKeys.paymentReceives() });
      saveInvoke(props?.onSuccess, data);
    },
  });
}

export function useEditPaymentReceive(
  props?: UseMutationOptions<void, Error, [number, EditPaymentReceivedBody]>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, EditPaymentReceivedBody]) =>
      editPaymentReceived(fetcher, id, values),
    onSuccess: (data, [id]) => {
      client.invalidateQueries({ queryKey: paymentReceivesKeys.detail(id) });
      commonInvalidateQueries(client);
      saveInvoke(props?.onSuccess, data);
    },
  });
}

export function useDeletePaymentReceive(
  props?: UseMutationOptions<void, Error, number>,
) {
  const client = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => deletePaymentReceived(fetcher, id),
    /**
     * Refresh the order register and other records linked to the deleted payment.
     */
    onSuccess: (data, id) => {
      client.invalidateQueries({ queryKey: salesChannelRegistersKey });
      client.invalidateQueries({ queryKey: paymentReceivesKeys.detail(id) });
      commonInvalidateQueries(client);
      saveInvoke(props?.onSuccess, data);
    },
  });
}

export function useBulkDeletePaymentReceives(
  props?: UseMutationOptions<void, Error, BulkDeletePaymentsReceivedBody>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (body: BulkDeletePaymentsReceivedBody) =>
      bulkDeletePaymentsReceived(fetcher, body),
    /**
     * Refresh order links and accounting data after the batch completes.
     */
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: salesChannelRegistersKey });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useValidateBulkDeletePaymentReceives(
  props?: UseMutationOptions<
    ValidateBulkDeletePaymentsReceivedResponse,
    Error,
    number[]
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: (ids: number[]) =>
      validateBulkDeletePaymentsReceived(fetcher, ids),
  });
}

export function usePaymentReceive(
  id: number | null | undefined,
  props?: Omit<UseQueryOptions<PaymentReceived>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: paymentReceivesKeys.detail(id),
    queryFn: () => fetchPaymentReceived(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function usePaymentReceiveEditPage(
  id: number | null | undefined,
  props?: Omit<
    UseQueryOptions<PaymentReceiveEditPageResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: paymentReceivesKeys.editPage(id),
    queryFn: () => fetchPaymentReceiveEditPage(fetcher, id!),
    enabled: id != null && (props?.enabled ?? true),
  });
}

export function useRefreshPaymentReceive() {
  const queryClient = useQueryClient();
  return {
    refresh: () =>
      queryClient.invalidateQueries({ queryKey: paymentReceivesKeys.all() }),
  };
}

export function useCreateNotifyPaymentReceiveBySMS(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: (id: number) => notifyPaymentReceiveBySms(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({
        queryKey: paymentReceivesKeys.notifyBySms(id),
      });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function usePaymentReceiveSMSDetail(
  paymentReceiveId: number | null | undefined,
  props?: Omit<
    UseQueryOptions<PaymentReceiveSmsDetailsResponse, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: paymentReceivesKeys.smsDetail(paymentReceiveId),
    queryFn: () => fetchPaymentReceiveSmsDetails(fetcher, paymentReceiveId!),
    enabled: paymentReceiveId != null && (props?.enabled ?? true),
  });
}

export function usePdfPaymentReceive(paymentReceiveId: number) {
  const fetcher = useApiFetcher();
  return usePdfDocument(() =>
    fetchPaymentReceivedPdf(fetcher, paymentReceiveId),
  );
}

export function useSendPaymentReceiveMail(
  props?: UseMutationOptions<
    SendPaymentReceiveMailResponse,
    Error,
    [number, SendPaymentReceiveMailBody]
  >,
): UseMutationResult<
  SendPaymentReceiveMailResponse,
  Error,
  [number, SendPaymentReceiveMailBody],
  unknown
> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, SendPaymentReceiveMailBody]) =>
      sendPaymentReceiveMail(fetcher, id, values),
    onSuccess: () => commonInvalidateQueries(queryClient),
  });
}

/**
 * Loads sender options and defaults for each new payment email draft.
 */
export function usePaymentReceivedMailState(
  paymentReceiveId: number,
  props?: UseQueryOptions<PaymentReceiveMailStateResponse, Error>,
): UseQueryResult<PaymentReceiveMailStateResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...mailDraftQueryOptions,
    ...props,
    queryKey: paymentReceivesKeys.mailOptions(paymentReceiveId),
    queryFn: () => fetchPaymentReceiveMail(fetcher, paymentReceiveId),
  });
}

export function usePaymentReceivedState(
  options?: UseQueryOptions<PaymentReceivedStateResponse, Error>,
): UseQueryResult<PaymentReceivedStateResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: paymentReceivesKeys.state(),
    queryFn: () => fetchPaymentReceivedState(fetcher),
  });
}

/**
 * Retrieves the payment received HTML content.
 */
export function useGetPaymentReceiveHtml(
  paymentReceivedId: number,
  options?: UseQueryOptions<PaymentReceivedHtmlContentResponse, Error>,
): UseQueryResult<PaymentReceivedHtmlContentResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: paymentReceivesKeys.html(paymentReceivedId),
    queryFn: () => fetchPaymentReceiveHtmlContent(fetcher, paymentReceivedId),
  });
}
