import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { useStatementColumns } from '../statementColumns';
import { dynamicColumns } from './dynamicColumns';
import type { ExpenseDetailsTableResponse } from '@bigcapital/sdk-ts';

interface ExpenseDetailsTableProps {
  table: ExpenseDetailsTableResponse['table'];
}

/** Displays expense transactions in server order followed by their filtered total. */
export function ExpenseDetailsTable({ table }: ExpenseDetailsTableProps) {
  const columns = useStatementColumns(table, dynamicColumns);

  return (
    <FinancialStatementTable
      reportId="expense-details"
      accountColumn="date"
      columns={columns}
      data={table.rows}
      enableSorting={false}
      enableGhostCells
      rowHeight={28}
      overscanRowCount={2}
      noResults={intl.get('report.expense_details.empty')}
    />
  );
}
