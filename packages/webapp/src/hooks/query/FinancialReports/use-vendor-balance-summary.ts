import {
  fetchVendorBalanceTable,
  fetchVendorBalanceXlsx,
  fetchVendorBalanceCsv,
  fetchVendorBalancePdf,
} from '@bigcapital/sdk-ts';
import {
  useQuery,
  useMutation,
  UseQueryOptions,
  UseMutationOptions,
} from '@tanstack/react-query';
import { downloadFile } from '../../useDownloadFile';
import { useApiFetcher } from '../../useRequest';
import { useFetcherPdf } from '../../useRequestPdf';
import { financialReportsKeys } from './query-keys';
import type {
  VendorBalanceTableQuery,
  VendorBalanceTableResponse,
  VendorBalanceCsvQuery,
  VendorBalanceXlsxQuery,
  VendorBalancePdfQuery,
} from '@bigcapital/sdk-ts';

/** Retrieves the vendor balance summary and its column definitions. */
export function useVendorsBalanceSummaryReport(
  query: VendorBalanceTableQuery,
  props?: Omit<
    UseQueryOptions<VendorBalanceTableResponse, Error>,
    'queryKey' | 'queryFn'
  >,
) {
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true });
  return useQuery({
    ...props,
    queryKey: financialReportsKeys.vendorBalanceSummary(query),
    /** Loads the table for the selected vendors and date. */
    queryFn: () => fetchVendorBalanceTable(fetcher, query),
  });
}

/** Exports the current vendor balance summary as XLSX. */
export function useVendorBalanceSummaryXlsxExport(
  query: VendorBalanceXlsxQuery,
  args?: Omit<UseMutationOptions<void, Error, void>, 'mutationFn'>,
) {
  const fetcher = useApiFetcher();
  return useMutation({
    ...args,
    /** Downloads the report with the same filters as the table. */
    mutationFn: () =>
      fetchVendorBalanceXlsx(fetcher, query).then((blob) =>
        downloadFile(blob, 'vendor_balance_summary.xlsx'),
      ),
  });
}

/** Exports the current vendor balance summary as CSV. */
export function useVendorBalanceSummaryCsvExport(
  query: VendorBalanceCsvQuery,
  args?: Omit<UseMutationOptions<void, Error, void>, 'mutationFn'>,
) {
  const fetcher = useApiFetcher();
  return useMutation({
    ...args,
    /** Downloads the report with the same filters as the table. */
    mutationFn: () =>
      fetchVendorBalanceCsv(fetcher, query).then((blob) =>
        downloadFile(blob, 'vendor_balance_summary.csv'),
      ),
  });
}

/** Loads the vendor balance summary for the PDF preview. */
export function useVendorBalanceSummaryPdfExport(query: VendorBalancePdfQuery) {
  const fetcher = useApiFetcher();
  return useFetcherPdf(() => fetchVendorBalancePdf(fetcher, query));
}
