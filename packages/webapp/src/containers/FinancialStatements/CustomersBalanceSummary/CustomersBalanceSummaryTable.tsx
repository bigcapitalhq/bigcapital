import intl from 'react-intl-universal';
import { ContactBalanceSummaryTable } from '../ContactBalanceSummary/ContactBalanceSummaryTable';
import { useCustomersBalanceSummaryContext } from './CustomersBalanceSummaryProvider';

interface CustomersBalanceSummaryTableProps {
  companyName: string;
}

/** Renders the customer balance summary for the selected company. */
export function CustomersBalanceSummaryTable({
  companyName,
}: CustomersBalanceSummaryTableProps) {
  const { customerBalanceSummary } = useCustomersBalanceSummaryContext();

  return (
    <ContactBalanceSummaryTable
      reportId="customers-balance"
      companyName={companyName}
      sheetType={intl.get('customers_balance_summary')}
      report={customerBalanceSummary}
    />
  );
}
