import {
  fetchExpensesByCategoryCsv,
  fetchExpensesByCategoryPdf,
  fetchExpensesByCategoryTable,
  fetchExpensesByCategoryXlsx,
} from '@bigcapital/sdk-ts';
import { useQuery } from '@tanstack/react-query';
import { useApiFetcher } from '../../useRequest';
import { financialReportsKeys } from './query-keys';
import type { ExpensesByCategoryReportQuery } from '@bigcapital/sdk-ts';
import { useAppIntlContext } from '@/components/AppIntlProvider';

export function useExpensesByCategory(query: ExpensesByCategoryReportQuery) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ enableCamelCaseTransform: true, locale });

  return useQuery({
    queryKey: [...financialReportsKeys.expensesByCategory(query), locale],
    queryFn: () => fetchExpensesByCategoryTable(fetcher, query),
  });
}

export function useExpensesByCategoryDownloads(
  query: ExpensesByCategoryReportQuery,
) {
  const { currentLocale: locale } = useAppIntlContext();
  const fetcher = useApiFetcher({ locale });

  return {
    csv: () => fetchExpensesByCategoryCsv(fetcher, query),
    xlsx: () => fetchExpensesByCategoryXlsx(fetcher, query),
    pdf: () => fetchExpensesByCategoryPdf(fetcher, query),
  };
}
