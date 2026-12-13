import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { statementCellColumn, useStatementColumns } from '../statementColumns';
import type { ReportColumn, StatementColumn } from '../statementColumns';
import type { ExpensesByCategoryTableResponse } from '@bigcapital/sdk-ts';
import { Align } from '@/constants';

const expenseColumns = (columns: ReportColumn[]): StatementColumn[] =>
  columns.map((column, index) => {
    const isAmount = column.key === 'amount';
    return {
      ...statementCellColumn({
        ...column,
        cellIndex: column.cellIndex ?? index,
      }),
      id: column.key,
      width: isAmount ? 200 : 400,
      align: isAmount ? Align.Right : undefined,
      money: isAmount,
      textOverview: true,
      disableSortBy: true,
    };
  });

export function ExpensesByCategoryTable({
  report: { table, meta, query },
}: {
  report: ExpensesByCategoryTableResponse;
}) {
  const columns = useStatementColumns(table, expenseColumns);
  return (
    <FinancialStatementTable
      reportId="expenses-by-category"
      companyName={meta.organizationName}
      sheetType={meta.sheetName}
      dateText={meta.formattedDateRange}
      basis={query.basis}
      columns={columns}
      rows={table.rows}
      noResults={intl.get('report.expenses_by_category.empty')}
    />
  );
}
