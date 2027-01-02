import {
  fetchSaleInvoices,
  fetchSaleInvoice,
  createSaleInvoice,
  editSaleInvoice,
  deleteSaleInvoice,
  bulkDeleteSaleInvoices,
  validateBulkDeleteSaleInvoices,
  deliverSaleInvoice,
  writeOffSaleInvoice,
  cancelWrittenOffSaleInvoice,
  fetchReceivableSaleInvoices,
  fetchSaleInvoiceMailState,
  sendSaleInvoiceMail,
  fetchSaleInvoiceState,
  fetchInvoicePayments,
  fetchSaleInvoiceHtml,
  fetchSaleInvoicePdf,
  notifySaleInvoiceBySms,
  fetchSaleInvoiceSmsDetails,
} from '@bigcapital/sdk-ts';
import {
  useQueryClient,
  useMutation,
  useQuery,
  UseMutationOptions,
  UseMutationResult,
  UseQueryOptions,
  UseQueryResult,
  type QueryClient,
} from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { usePdfDocument } from '../../useRequestPdf';
import { accountsKeys } from '../accounts/query-keys';
import { mailDraftQueryOptions } from '../base';
import { creditNotesKeys } from '../credit-note/query-keys';
import { CUSTOMER, customersKeys } from '../customers/query-keys';
import { estimatesKeys } from '../estimates/query-keys';
import { financialReportsKeys } from '../FinancialReports/query-keys';
import { itemsKeys } from '../items/query-keys';
import { organizationKeys } from '../organization/query-keys';
import { salesChannelRegistersKey } from '../sales-channels/query-keys';
import { settingsKeys } from '../settings/query-keys';
import { invoicesKeys, SALE_INVOICE } from './query-keys';
import type {
  components,
  SaleInvoicesListResponse,
  ReceivableSaleInvoicesResponse,
  SaleInvoice,
  CreateSaleInvoiceBody,
  CreateSaleInvoiceResponse,
  EditSaleInvoiceBody,
  GetSaleInvoicesQuery,
  ValidateBulkDeleteSaleInvoicesResponse,
  SaleInvoiceStateResponse,
  InvoicePaymentTransactionsResponse,
  SaleInvoiceHtmlContentResponse,
  SaleInvoiceSmsDetailsResponse,
} from '@bigcapital/sdk-ts';
import { useIdempotentMutationFn } from '@/hooks/useIdempotentMutationFn';

/** Refreshes invoice and customer lists and the accounting data affected by posting. */
function commonInvalidateQueries(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: invoicesKeys.all() });
  queryClient.invalidateQueries({ queryKey: customersKeys.all() });
  queryClient.invalidateQueries({ queryKey: itemsKeys.all() });
  queryClient.invalidateQueries({ queryKey: settingsKeys.invoices() });
  queryClient.invalidateQueries({ queryKey: financialReportsKeys.all() });
  queryClient.invalidateQueries({
    queryKey: financialReportsKeys.transactionsByReference().slice(0, 1),
  });
  queryClient.invalidateQueries({ queryKey: accountsKeys.all() });
  queryClient.invalidateQueries({
    queryKey: creditNotesKeys.reconcile(null).slice(0, 1),
  });
  queryClient.invalidateQueries({
    queryKey: creditNotesKeys.reconciles(null).slice(0, 1),
  });
  queryClient.invalidateQueries({
    queryKey: organizationKeys.mutateAbilities(),
  });
}

/** Refreshes cached details as well as lists when a workspace reports delivery without IDs. */
export function invalidateDeliveredInvoiceQueries(queryClient: QueryClient) {
  commonInvalidateQueries(queryClient);
  queryClient.invalidateQueries({ queryKey: [SALE_INVOICE] });
  queryClient.invalidateQueries({ queryKey: [CUSTOMER] });
}

/** Creates an invoice and exposes the assigned ID for follow-up actions. */
export function useCreateInvoice(
  props?: UseMutationOptions<
    CreateSaleInvoiceResponse,
    Error,
    CreateSaleInvoiceBody
  >,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  const mutationFn = useIdempotentMutationFn(
    /** Reuse the key when retrying an invoice whose save result is unknown. */
    (values: CreateSaleInvoiceBody, idempotencyKey) =>
      createSaleInvoice(fetcher, values, idempotencyKey),
  );
  return useMutation({
    ...props,
    mutationFn,
    /** Refresh the new invoice and the customer and estimate it belongs to. */
    onSuccess: (_data, values) => {
      const customerId = values.customerId as unknown as number;
      queryClient.invalidateQueries({
        queryKey: customersKeys.detail(customerId),
      });
      queryClient.invalidateQueries({ queryKey: estimatesKeys.all() });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useEditInvoice(
  props?: UseMutationOptions<void, Error, [number, EditSaleInvoiceBody]>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();
  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, EditSaleInvoiceBody]) =>
      editSaleInvoice(fetcher, id, values),
    onSuccess: (_data, [id, values]) => {
      const customerId = values.customerId as unknown as number;
      queryClient.invalidateQueries({ queryKey: invoicesKeys.detail(id) });
      queryClient.invalidateQueries({
        queryKey: customersKeys.detail(customerId),
      });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useDeleteInvoice(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => deleteSaleInvoice(fetcher, id),
    /**
     * Refresh the order register and other records linked to the deleted invoice.
     */
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: salesChannelRegistersKey });
      queryClient.invalidateQueries({ queryKey: invoicesKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: estimatesKeys.all() });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useBulkDeleteInvoices(
  props?: UseMutationOptions<
    void,
    Error,
    { ids: number[]; skipUndeletable?: boolean }
  >,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ({
      ids,
      skipUndeletable = false,
    }: {
      ids: number[];
      skipUndeletable?: boolean;
    }) => bulkDeleteSaleInvoices(fetcher, { ids, skipUndeletable }),
    /**
     * Refresh order links and accounting data after the batch completes.
     */
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: salesChannelRegistersKey });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useValidateBulkDeleteInvoices(
  props?: UseMutationOptions<
    ValidateBulkDeleteSaleInvoicesResponse,
    Error,
    number[]
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useMutation({
    ...props,
    mutationFn: (ids: number[]) => validateBulkDeleteSaleInvoices(fetcher, ids),
  });
}

export function useInvoices(
  query?: GetSaleInvoicesQuery,
  props?: UseQueryOptions<SaleInvoicesListResponse, Error>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    placeholderData: (previousData) => previousData,
    ...props,
    queryKey: invoicesKeys.list(query),
    queryFn: () => fetchSaleInvoices(fetcher, query),
  });
}

export function useDeliverInvoice(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (invoiceId: number) => deliverSaleInvoice(fetcher, invoiceId),
    onSuccess: (_data, invoiceId) => {
      queryClient.invalidateQueries({
        queryKey: invoicesKeys.detail(invoiceId),
      });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useInvoice(
  invoiceId: number | null | undefined,
  props?: Omit<UseQueryOptions<SaleInvoice>, 'queryKey' | 'queryFn'>,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: invoicesKeys.detail(invoiceId),
    queryFn: () => fetchSaleInvoice(fetcher, invoiceId as number),
    enabled: invoiceId != null && (props?.enabled ?? true),
  });
}

/**
 * Retrieve the invoice pdf document data.
 */
export function usePdfInvoice(invoiceId: number) {
  const fetcher = useApiFetcher();
  return usePdfDocument(() => fetchSaleInvoicePdf(fetcher, invoiceId));
}

export function useInvoiceHtml(
  invoiceId: number,
  options?: UseQueryOptions<SaleInvoiceHtmlContentResponse, Error>,
): UseQueryResult<SaleInvoiceHtmlContentResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...options,
    queryKey: invoicesKeys.html(invoiceId),
    queryFn: () => fetchSaleInvoiceHtml(fetcher, invoiceId),
  });
}

/** Loads the selected customer's invoices that can receive a payment. */
export function useDueInvoices(
  customerId: number,
  props?: Omit<
    UseQueryOptions<ReceivableSaleInvoicesResponse, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: invoicesKeys.due(customerId),
    queryFn: () => fetchReceivableSaleInvoices(fetcher, customerId),
  });
}

export function useRefreshInvoices() {
  const queryClient = useQueryClient();

  return {
    refresh: () => {
      queryClient.invalidateQueries({ queryKey: invoicesKeys.all() });
    },
  };
}

export function useCreateBadDebt(
  props?: UseMutationOptions<void, Error, [number, Record<string, unknown>]>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, values]: [number, Record<string, unknown>]) =>
      writeOffSaleInvoice(fetcher, id, values),
    onSuccess: (_data, [id]) => {
      queryClient.invalidateQueries({ queryKey: invoicesKeys.badDebt(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useCancelBadDebt(
  props?: UseMutationOptions<void, Error, number>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: (id: number) => cancelWrittenOffSaleInvoice(fetcher, id),
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({
        queryKey: invoicesKeys.cancelBadDebt(id),
      });
      commonInvalidateQueries(queryClient);
    },
  });
}

export type InvoiceSmsNotificationKey = 'details' | 'reminder';

export function useCreateNotifyInvoiceBySMS(
  props?: UseMutationOptions<void, Error, [number, InvoiceSmsNotificationKey]>,
) {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher();

  return useMutation({
    ...props,
    mutationFn: ([id, notificationKey]: [number, InvoiceSmsNotificationKey]) =>
      notifySaleInvoiceBySms(fetcher, id, notificationKey),
    onSuccess: (_data, [id]) => {
      queryClient.invalidateQueries({ queryKey: invoicesKeys.notifyBySms(id) });
      commonInvalidateQueries(queryClient);
    },
  });
}

export function useInvoiceSMSDetail(
  invoiceId: number | null | undefined,
  notificationKey: InvoiceSmsNotificationKey = 'details',
  props?: Omit<
    UseQueryOptions<SaleInvoiceSmsDetailsResponse, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...props,
    queryKey: [...invoicesKeys.smsDetail(invoiceId), notificationKey],
    queryFn: () =>
      fetchSaleInvoiceSmsDetails(fetcher, invoiceId!, notificationKey),
    enabled: invoiceId != null && (props?.enabled ?? true),
  });
}

export function useInvoicePaymentTransactions(
  invoiceId: number | null | undefined,
  props?: Omit<
    UseQueryOptions<InvoicePaymentTransactionsResponse>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: invoicesKeys.paymentTransactions(invoiceId),
    queryFn: () => fetchInvoicePayments(fetcher, invoiceId!),
    enabled: invoiceId != null && (props?.enabled ?? true),
  });
}

// # Send sale invoice mail.
export interface SendSaleInvoiceMailValues {
  id: number;
  values: {
    subject: string;
    message: string;
    from?: string[];
    to: Array<string>;
    cc?: Array<string>;
    bcc?: Array<string>;
    attachInvoice?: boolean;
  };
}

export type SendSaleInvoiceMailResponse = void;

/** Queues the invoice email and leaves posting to the mail worker. */
export function useSendSaleInvoiceMail(
  options?: UseMutationOptions<
    SendSaleInvoiceMailResponse,
    Error,
    SendSaleInvoiceMailValues
  >,
): UseMutationResult<
  SendSaleInvoiceMailResponse,
  Error,
  SendSaleInvoiceMailValues
> {
  const queryClient = useQueryClient();
  const fetcher = useApiFetcher({ suppressServerErrorToast: true });

  return useMutation({
    ...options,
    /** Submit the edited email for the saved invoice. */
    mutationFn: (value: SendSaleInvoiceMailValues) =>
      sendSaleInvoiceMail(fetcher, value.id, value.values),
    /** Mark cached lists stale on queue acceptance and refetch when delivery commits. */
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: invoicesKeys.all(),
        refetchType: 'none',
      });
      queryClient.invalidateQueries({
        queryKey: customersKeys.all(),
        refetchType: 'none',
      });
    },
  });
}

// # Get sale invoice mail state.
export interface GetSaleInvoiceDefaultOptionsResponse {
  companyName: string;
  companyLogoUri: string;
  customerName: string;
  dueDate: string;
  dueDateFormatted: string;
  dueAmount: number;
  dueAmountFormatted: string;
  entries: Array<{
    quantity: number;
    quantityFormatted: string;
    rate: number;
    rateFormatted: string;
    total: number;
    totalFormatted: string;
  }>;
  formatArgs: Record<string, string>;
  from: string[];
  fromOptions: components['schemas']['AddressItemDto'][];
  to: string[];
  invoiceDate: string;
  invoiceDateFormatted: string;
  invoiceNo: string;
  message: string;
  subject: string;
  subtotal: number;
  subtotalFormatted: string;
  discountAmount: number;
  discountAmountFormatted: string;
  discountLabel: string;
  discountPercentage: number;
  discountPercentageFormatted: string;
  adjustment: number;
  adjustmentFormatted: string;
  total: number;
  totalFormatted: string;
  attachInvoice: boolean;
  primaryColor: string;
}

/**
 * Loads sender options and defaults for each new invoice email draft.
 */
export function useSaleInvoiceMailState(
  invoiceId: number,
  options?: UseQueryOptions<GetSaleInvoiceDefaultOptionsResponse, Error>,
): UseQueryResult<GetSaleInvoiceDefaultOptionsResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...mailDraftQueryOptions,
    ...options,
    queryKey: invoicesKeys.defaultOptions(invoiceId),
    queryFn: () =>
      fetchSaleInvoiceMailState(
        fetcher,
        invoiceId,
      ) as Promise<GetSaleInvoiceDefaultOptionsResponse>,
  });
}

// # Get sale invoice state.
export type GetSaleInvoiceStateResponse = SaleInvoiceStateResponse;

export function useGetSaleInvoiceState(
  options?: UseQueryOptions<GetSaleInvoiceStateResponse, Error>,
): UseQueryResult<GetSaleInvoiceStateResponse, Error> {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });

  return useQuery({
    ...options,
    queryKey: invoicesKeys.state(),
    queryFn: () =>
      fetchSaleInvoiceState(fetcher).then(
        (data: GetSaleInvoiceStateResponse & { data?: unknown }) =>
          (data?.data ?? data) as GetSaleInvoiceStateResponse,
      ),
  });
}
