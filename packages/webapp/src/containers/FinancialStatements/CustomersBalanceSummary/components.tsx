import { ContactBalanceSummaryExportMenu } from '../ContactBalanceSummary/ContactBalanceSummaryExportMenu';
import { FinancialLoadingBar } from '../FinancialLoadingBar';
import { useCustomersBalanceSummaryContext } from './CustomersBalanceSummaryProvider';
import { If } from '@/components';
import {
  useCustomerBalanceSummaryCsvExport,
  useCustomerBalanceSummaryXlsxExport,
} from '@/hooks/query';

/** Shows the loading bar while the customer balance summary refreshes. */
export function CustomersBalanceLoadingBar() {
  const { isCustomersBalanceFetching } = useCustomersBalanceSummaryContext();

  return (
    <If condition={isCustomersBalanceFetching}>
      <FinancialLoadingBar />
    </If>
  );
}

/** Exports the customer balance summary using the current report filters. */
export function CustomerBalanceSummaryExportMenu() {
  const { httpQuery } = useCustomersBalanceSummaryContext();
  const { mutateAsync: xlsxExport } =
    useCustomerBalanceSummaryXlsxExport(httpQuery);
  const { mutateAsync: csvExport } =
    useCustomerBalanceSummaryCsvExport(httpQuery);

  return (
    <ContactBalanceSummaryExportMenu
      xlsxExport={xlsxExport}
      csvExport={csvExport}
    />
  );
}
