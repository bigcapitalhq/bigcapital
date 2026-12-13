import {
  fetchExpenseDetailsCsv,
  fetchExpenseDetailsPdf,
  fetchExpenseDetailsTable,
  fetchExpenseDetailsXlsx,
} from '@bigcapital/sdk-ts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import intl from 'react-intl-universal';
import { useApiFetcher } from '../../useRequest';
import { financialReportsKeys } from './query-keys';
import { useReportExport } from './use-report-export';
import type { ExpenseDetailsReportQuery } from '@bigcapital/sdk-ts';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export function useExpenseDetails(query: ExpenseDetailsReportQuery) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true, locale });

  return useQuery({
    queryKey: [...financialReportsKeys.expenseDetails(query), locale],
    queryFn: () => fetchExpenseDetailsTable(fetcher, query),
    placeholderData: keepPreviousData,
  });
}

export function useExpenseDetailsExport(query: ExpenseDetailsReportQuery) {
  return useReportExport(query, {
    filename: intl.get('report.expense_details.filename'),
    errorMessage: intl.get('report.expense_details.export_failed'),
    csv: fetchExpenseDetailsCsv,
    xlsx: fetchExpenseDetailsXlsx,
    pdf: fetchExpenseDetailsPdf,
  });
}
