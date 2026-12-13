import { useMemo } from 'react';
import styled from 'styled-components';
import { getReportCellTestId, getReportRowTestId } from './reportTestIds';
import type { DataTableProps } from '@/components/Datatable/types';
import type { ComponentProps } from 'react';
import { FinancialSheet } from '@/components/FinancialSheet/FinancialSheet';
import { ReportDataTable } from '@/components/FinancialSheet/ReportDataTable';
import { TableStyle } from '@/constants';
import { NS } from '@/constants/classes';
import { defaultExpanderReducer, tableRowTypesToClassnames } from '@/utils';

interface StatementRow {
  rowTypes?: string[];
  children?: StatementRow[];
}

interface FinancialStatementTableProps
  extends Pick<
    ComponentProps<typeof FinancialSheet>,
    'companyName' | 'sheetType' | 'dateText' | 'basis'
  > {
  reportId: string;
  columns: DataTableProps['columns'];
  rows?: StatementRow[];
  noResults?: DataTableProps['noResults'];
  /** Maximum depth of rows expanded on load. */
  initialExpansionDepth?: number;
  headerLoading?: boolean;
  sorting?: Pick<
    DataTableProps,
    'manualSortBy' | 'autoResetSortBy' | 'initialSortBy' | 'onFetchData'
  >;
}

const EMPTY_ROWS: StatementRow[] = [];

/** Renders the account hierarchy and closing subtotals for financial statements. */
export function FinancialStatementTable({
  reportId,
  columns,
  rows = EMPTY_ROWS,
  noResults,
  initialExpansionDepth = 3,
  headerLoading,
  sorting,
  ...sheetProps
}: FinancialStatementTableProps) {
  const expanded = useMemo(
    () => defaultExpanderReducer(rows, initialExpansionDepth),
    [rows, initialExpansionDepth],
  );

  return (
    <FinancialSheet {...sheetProps}>
      <StatementDataTable
        {...sorting}
        columns={columns}
        data={rows}
        noResults={noResults}
        rowClassNames={tableRowTypesToClassnames}
        rowTestId={getReportRowTestId(reportId)}
        cellTestId={getReportCellTestId(reportId)}
        noInitialFetch={true}
        expandable={rows.some((row) => row.children?.length)}
        expanded={expanded}
        headerLoading={headerLoading}
        sticky={true}
        styleName={TableStyle.Constrant}
      />
    </FinancialSheet>
  );
}

const StatementDataTable = styled(ReportDataTable)`
  --color-table-text-color: #252a31;
  --color-table-total-text-color: #000;
  --color-table-total-border-top: #bbb;
  --color-table-total-border-bottom: #000;

  .${NS}-dark & {
    --color-table-text-color: var(--color-light-gray1);
    --color-table-total-text-color: var(--color-light-gray4);
    --color-table-total-border-top: var(--color-dark-gray5);
    --color-table-total-border-bottom: var(--color-dark-gray5);
  }

  .table .tbody .tr:not(.no-results) {
    .td {
      border-bottom-width: 0;
      padding-top: 0.32rem;
      padding-bottom: 0.32rem;
      color: var(--color-table-text-color);
    }

    &.is-expanded .td:not(:first-child) .cell-inner {
      visibility: hidden;
    }

    &.row_type--TOTAL .td,
    &.row_type--NET_INCOME .td {
      color: var(--color-table-total-text-color);
      font-weight: 500;
      border-top: 1px solid var(--color-table-total-border-top);
    }

    &.row_type--TOTAL:last-of-type .td,
    &.row_type--TOTAL.row-id--ASSETS .td,
    &.row_type--TOTAL.row-id--LIABILITY_EQUITY .td {
      border-bottom: 3px double var(--color-table-total-border-bottom);
    }
  }
`;
