import {
  fetchReconciliationStatusCsv,
  fetchReconciliationStatusPdf,
  fetchReconciliationStatusTable,
  fetchReconciliationStatusXlsx,
} from '@bigcapital/sdk-ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { financialReportsKeys } from './query-keys';
import type { ReconciliationStatusReportQuery } from '@bigcapital/sdk-ts';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export function useReconciliationStatus(
  query: ReconciliationStatusReportQuery,
) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true, locale });

  return useQuery({
    queryKey: [...financialReportsKeys.reconciliationStatus(query), locale],
    queryFn: () => fetchReconciliationStatusTable(fetcher, query),
    placeholderData: keepPreviousData,
  });
}

export function useReconciliationStatusDownloads(
  query: ReconciliationStatusReportQuery,
) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ locale });

  return {
    csv: () => fetchReconciliationStatusCsv(fetcher, query),
    xlsx: () => fetchReconciliationStatusXlsx(fetcher, query),
    pdf: () => fetchReconciliationStatusPdf(fetcher, query),
  };
}
