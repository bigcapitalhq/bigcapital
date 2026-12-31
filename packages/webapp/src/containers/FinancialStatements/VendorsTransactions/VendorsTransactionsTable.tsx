import intl from 'react-intl-universal';
import { ContactTransactionsTable } from '../ContactTransactions/ContactTransactionsTable';
import { useVendorsTransactionsContext } from './VendorsTransactionsProvider';

interface VendorsTransactionsTableProps {
  companyName: string;
}

/**
 * Vendors transactions table.
 */
export function VendorsTransactionsTable({
  // #ownProps
  companyName,
}: VendorsTransactionsTableProps) {
  // Vendor transactions context.
  const { vendorsTransactions } = useVendorsTransactionsContext();

  return (
    <ContactTransactionsTable
      reportId="vendors-transactions"
      companyName={companyName}
      sheetType={intl.get('vendors_transactions')}
      report={vendorsTransactions}
    />
  );
}
