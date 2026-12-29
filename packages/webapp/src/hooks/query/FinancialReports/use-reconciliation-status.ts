import {
  fetchReconciliationStatusCsv,
  fetchReconciliationStatusPdf,
  fetchReconciliationStatusTable,
  fetchReconciliationStatusXlsx,
} from '@bigcapital/sdk-ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import intl from 'react-intl-universal';
import { useApiFetcher } from '../../useRequest';
import { financialReportsKeys } from './query-keys';
import { useReportExport } from './use-report-export';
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

export function useReconciliationStatusExport(
  query: ReconciliationStatusReportQuery,
) {
  return useReportExport(query, {
    filename: intl.get('report.reconciliation_status.filename'),
    errorMessage: intl.get('report.reconciliation_status.export_failed'),
    csv: fetchReconciliationStatusCsv,
    xlsx: fetchReconciliationStatusXlsx,
    pdf: fetchReconciliationStatusPdf,
  });
}
