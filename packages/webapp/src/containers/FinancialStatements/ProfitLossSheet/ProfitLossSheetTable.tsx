import intl from 'react-intl-universal';
import { FinancialStatementTable } from '../FinancialStatementTable';
import { profitLossColumns, useStatementColumns } from '../statementColumns';
import { useFinancialReportSorting } from '../useReportSorting';
import { useProfitLossSheetContext } from './ProfitLossProvider';
import { FinancialSheet } from '@/components';

interface ProfitLossSheetTableProps {
  companyName: string;
}

/**
 * Renders the shared table with Profit & Loss columns and filters.
 */
export function ProfitLossSheetTable({
  companyName,
}: ProfitLossSheetTableProps) {
  const { profitLossSheet, pageQuery, setPageQuery } =
    useProfitLossSheetContext();
  const table = profitLossSheet?.table;
  const query = profitLossSheet?.query;
  const meta = profitLossSheet?.meta;

  const columns = useStatementColumns(table, profitLossColumns);

  const sortingProps = useFinancialReportSorting({
    pageQuery,
    setPageQuery,
  });

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('profit_loss_sheet')}
      dateText={meta?.formattedDateRange}
      basis={query?.basis}
    >
      <FinancialStatementTable
        reportId="profit-loss"
        initialExpansionDepth={3}
        numFrozenColumns={1}
        columns={columns}
        data={table?.rows ?? []}
        {...sortingProps}
      />
    </FinancialSheet>
  );
}
