import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { balanceSheetColumns, useStatementColumns } from '../statementColumns';
import { useFinancialReportSorting } from '../useReportSorting';
import { useBalanceSheetContext } from './BalanceSheetProvider';

interface BalanceSheetTableProps {
  companyName: string;
}

/**
 * Renders the shared table with Balance Sheet columns and filters.
 */
export function BalanceSheetTable({ companyName }: BalanceSheetTableProps) {
  const { balanceSheet, pageQuery, setPageQuery } = useBalanceSheetContext();
  const columns = useStatementColumns(balanceSheet?.table, balanceSheetColumns);
  const { sortableTableProps } = useFinancialReportSorting({
    pageQuery,
    setPageQuery,
  });

  return (
    <FinancialStatementTable
      reportId="balance-sheet"
      companyName={companyName}
      sheetType={intl.get('balance_sheet')}
      dateText={
        balanceSheet?.meta?.formattedDateRange ??
        balanceSheet?.meta?.formattedAsDate
      }
      basis={balanceSheet?.query.basis}
      columns={columns}
      rows={balanceSheet?.table?.rows}
      sorting={sortableTableProps}
      headerLoading={true}
    />
  );
}
