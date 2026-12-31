import intl from 'react-intl-universal';
import { ContactTransactionsTable } from '../ContactTransactions/ContactTransactionsTable';
import { useCustomersTransactionsContext } from './CustomersTransactionsProvider';

interface CustomersTransactionsTableProps {
  companyName: string;
}

/**
 * Customers transactions table.
 */
export function CustomersTransactionsTable({
  // #ownProps
  companyName,
}: CustomersTransactionsTableProps) {
  // Customers transactions context.
  const { customersTransactions } = useCustomersTransactionsContext();

  return (
    <ContactTransactionsTable
      reportId="customers-transactions"
      companyName={companyName}
      sheetType={intl.get('customers_transactions')}
      report={customersTransactions}
    />
  );
}
