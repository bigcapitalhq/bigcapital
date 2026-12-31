import { ContactBalanceSummaryExportMenu } from '../ContactBalanceSummary/ContactBalanceSummaryExportMenu';
import { FinancialLoadingBar } from '../FinancialLoadingBar';
import { useVendorsBalanceSummaryContext } from './VendorsBalanceSummaryProvider';
import { If } from '@/components';
import {
  useVendorBalanceSummaryCsvExport,
  useVendorBalanceSummaryXlsxExport,
} from '@/hooks/query';

/** Shows the loading bar while the vendor balance summary refreshes. */
export function VendorsSummarySheetLoadingBar() {
  const { isVendorsBalanceFetching } = useVendorsBalanceSummaryContext();

  return (
    <If condition={isVendorsBalanceFetching}>
      <FinancialLoadingBar />
    </If>
  );
}

/** Exports the vendor balance summary using the current report filters. */
export function VendorSummarySheetExportMenu() {
  const { httpQuery } = useVendorsBalanceSummaryContext();
  const { mutateAsync: xlsxExport } =
    useVendorBalanceSummaryXlsxExport(httpQuery);
  const { mutateAsync: csvExport } =
    useVendorBalanceSummaryCsvExport(httpQuery);

  return (
    <ContactBalanceSummaryExportMenu
      xlsxExport={xlsxExport}
      csvExport={csvExport}
    />
  );
}
