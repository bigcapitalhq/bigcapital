import intl from 'react-intl-universal';
import { ContactBalanceSummaryTable } from '../ContactBalanceSummary/ContactBalanceSummaryTable';
import { useVendorsBalanceSummaryContext } from './VendorsBalanceSummaryProvider';

interface VendorsBalanceSummaryTableProps {
  companyName: string;
}

/** Renders the vendor balance summary for the selected company. */
export function VendorsBalanceSummaryTable({
  //#ownProps
  companyName,
}: VendorsBalanceSummaryTableProps) {
  const { vendorBalanceSummary } = useVendorsBalanceSummaryContext();

  return (
    <ContactBalanceSummaryTable
      reportId="vendors-balance"
      companyName={companyName}
      sheetType={intl.get('vendors_balance_summary')}
      report={vendorBalanceSummary}
    />
  );
}
