import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useCashFlowStatementContext } from './CashFlowStatementProvider';
import { useCashFlowStatementColumns } from './components';
import { FinancialSheet } from '@/components';

interface CashFlowStatementTableProps {
  companyName: string;
}

/** Displays the cash flow hierarchy with its opening and closing balances. */
export function CashFlowStatementTable({
  companyName,
}: CashFlowStatementTableProps) {
  const { cashFlowStatement, query } = useCashFlowStatementContext();
  const tableRows = cashFlowStatement?.tableRows ?? [];
  const meta = cashFlowStatement?.meta;

  const columns = useCashFlowStatementColumns();

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('statement_of_cash_flow')}
      dateText={meta?.formattedDateRange}
      basis={query.basis as 'cash' | 'accrual' | undefined}
    >
      <FinancialStatementTable
        reportId="cash-flow"
        columns={columns}
        data={tableRows}
        initialExpansionDepth={4}
        numFrozenColumns={1}
        enableSorting={false}
      />
    </FinancialSheet>
  );
}
