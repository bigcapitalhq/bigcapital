import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { balanceSheetColumns, useStatementColumns } from '../statementColumns';
import { useFinancialReportSorting } from '../useReportSorting';
import { useBalanceSheetContext } from './BalanceSheetProvider';
import { FinancialSheet } from '@/components';

interface BalanceSheetTableProps {
  companyName: string;
}

/**
 * Renders the shared table with Balance Sheet columns and filters.
 */
export function BalanceSheetTable({ companyName }: BalanceSheetTableProps) {
  const { balanceSheet, pageQuery, setPageQuery } = useBalanceSheetContext();
  const columns = useStatementColumns(balanceSheet?.table, balanceSheetColumns);
  const sortingProps = useFinancialReportSorting({
    pageQuery,
    setPageQuery,
  });

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('balance_sheet')}
      dateText={
        balanceSheet?.meta?.formattedDateRange ??
        balanceSheet?.meta?.formattedAsDate
      }
      basis={balanceSheet?.query.basis}
    >
      <FinancialStatementTable
        reportId="balance-sheet"
        initialExpansionDepth={3}
        numFrozenColumns={1}
        columns={columns}
        data={balanceSheet?.table?.rows ?? []}
        {...sortingProps}
      />
    </FinancialSheet>
  );
}
