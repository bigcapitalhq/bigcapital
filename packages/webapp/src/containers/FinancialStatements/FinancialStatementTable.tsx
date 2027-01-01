import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { sortFn_alphanumeric } from '@tanstack/react-table';
import classNames from 'classnames';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { getReportCellTestId, getReportRowTestId } from './reportTestIds';
import { statementAmount, statementCellClassName } from './statementCells';
import { useReportColumnSizing } from './useReportColumnSizing';
import type { TransactionReference } from './utils/transactionDrawer';
import type { components } from '@bigcapital/sdk-ts';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { DASHBOARD_ROW_EXPANDER_ICON_PROPS } from '@/components/Datatable/blueprintTable';
import { NS } from '@/constants/classes';

type FinancialRow = components['schemas']['FinancialTableRowDto'];
// The base SDK row leaves IDs and report-specific metadata unspecified.
export type StatementRow = Omit<FinancialRow, 'id' | 'meta'> & {
  id: FinancialRow['id'] | string | number;
  meta?: Partial<TransactionReference> & Record<string, unknown>;
};
export type FinancialStatementColumn =
  BP_TableProps<StatementRow>['columns'][number];

export type FinancialStatementTableProps = BP_TableProps<StatementRow> & {
  reportId?: string;
  accountColumn?: string;
  /** Maximum depth of rows expanded on load. */
  initialExpansionDepth?: number;
  noResults?: string;
};

const defaultColumn: FinancialStatementTableProps['defaultColumn'] = {
  /** Keeps the grand total below report rows in both sort directions. */
  sortFn(left, right, columnId) {
    const totalOrder =
      Number(left.original.rowTypes[0]?.toLowerCase() === 'total') -
      Number(right.original.rowTypes[0]?.toLowerCase() === 'total');
    const column = left.table.getColumn(columnId);
    if (totalOrder) {
      return column?.getIsSorted() === 'desc' ? -totalOrder : totalOrder;
    }
    if (column?.columnDef.meta?.tabularNums) {
      return (
        statementAmount(left.getValue(columnId)) -
        statementAmount(right.getValue(columnId))
      );
    }
    return sortFn_alphanumeric(left, right, columnId);
  },
};

/** Distinguishes each section from the closing subtotal that shares its ID. */
function statementRowId(
  row: StatementRow,
  index: number,
  parent?: { id: string },
) {
  // Cash Flow subtotals, contact reports and item reports can omit row IDs.
  if (row.id == null)
    return `${parent?.id ?? 'root'}-${row.rowTypes[0]}-${index}`;
  return `${row.rowTypes[0]}-${row.id}`;
}

/** Opens the requested account levels using IDs that survive backend sorting. */
function expandedSections(rows: readonly StatementRow[], depth: number) {
  const expanded: Record<string, boolean> = {};
  /** Collects only parents that can expose child rows. */
  function visit(
    nodes: readonly StatementRow[],
    remaining: number,
    parent?: { id: string },
  ) {
    if (remaining <= 0) return;
    for (const [index, node] of nodes.entries()) {
      if (node.children?.length) {
        const id = statementRowId(node, index, parent);
        expanded[id] = true;
        visit(node.children, remaining - 1, { id });
      }
    }
  }
  visit(rows, depth);
  return expanded;
}

/** Renders the account hierarchy and closing subtotals for financial statements. */
export function FinancialStatementTable({
  reportId = 'financial-statement',
  accountColumn = 'name',
  data,
  htmlProps,
  initialExpansionDepth = 0,
  noResults,
  state,
  ...tableProps
}: FinancialStatementTableProps) {
  const sizingProps = useReportColumnSizing(state);
  const rowTestId = getReportRowTestId(reportId);
  const cellTestId = getReportCellTestId(reportId);
  const expanded = useMemo(
    () => expandedSections(data, initialExpansionDepth),
    [data, initialExpansionDepth],
  );

  return (
    <StatementDataTable className={reportId}>
      <BlueprintTable<StatementRow>
        htmlProps={{
          ...htmlProps,
          className: classNames('table--finance', htmlProps?.className),
        }}
        data={data}
        defaultColumn={defaultColumn}
        key={data.length ? 'loaded' : 'empty'}
        initialExpandedRows={expanded}
        getRowId={statementRowId}
        getSubRows={(row) => row.children}
        autoResetExpanded={false}
        rowExpanderIconProps={DASHBOARD_ROW_EXPANDER_ICON_PROPS}
        rowExpanderButtonProps={(row) => ({
          'aria-label': row.getValue<string>(accountColumn),
          'data-testId': 'expand-toggle',
        })}
        getCellProps={(cell) => ({
          className: statementCellClassName(cell),
          'data-expanded': cell.row.getIsExpanded() || undefined,
          'data-last-row':
            cell.row.original === data[data.length - 1] || undefined,
          'data-testId':
            cell.column.id === accountColumn
              ? rowTestId(cell.row)
              : cellTestId(cell.row, cell),
        })}
        enableRowHeader={false}
        autoHeight
        enableRowVirtualization
        rowHeight={30}
        overscanRowCount={12}
        {...sizingProps}
        {...tableProps}
      />
      {!data.length && (
        <div className="no-results" role="status">
          {noResults ?? intl.get('there_is_no_results_in_the_table')}
        </div>
      )}
    </StatementDataTable>
  );
}

const StatementDataTable = styled.div`
  .table--finance {
    --bp6-table-inset-border-bottom-default: inset 0 0 0 0;
    --bp6-table-inset-border-right-frozen: inset 0 0 0 0;
    --bp6-table-inset-border-right-default: inset 0 0 0 0;
    --bp6-table-dark-cell-text-color: var(--color-light-gray1);
    color: #252a31;
  }

  .table--finance
    .${NS}-table-quadrant-top-left
    .${NS}-table-column-headers
    .${NS}-table-header {
    box-shadow:
      inset 0 1px var(--color-datatable-constrant-head-border),
      inset 0 -1px var(--color-datatable-constrant-head-border);
  }

  &:is(.balance-sheet, .profit-loss, .cash-flow, .budget-vs-actual)
    [data-expanded]:not(.name, .account)
    .cell-inner {
    visibility: hidden;
  }

  &.cash-flow .row_type--ACCOUNTS {
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
  }

  &.cash-flow .row_type--NET_INCOME {
    border-top: none;
  }

  .row_type--total,
  .row_type--Total,
  .row_type--TOTAL,
  .row_type--NET_INCOME {
    --bp6-table-dark-cell-text-color: var(--color-light-gray4);
    font-weight: 500;
    color: #000;
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
  }

  .row_type--total,
  .row_type--Total,
  &:is(
      .trial-balance,
      .expense-details,
      .customers-balance,
      .vendors-balance,
      .sales-by-items,
      .purchases-by-items,
      .inventory-valuation,
      .inventory-summary
    )
    .row_type--TOTAL,
  &.profit-loss .row_type--TOTAL.row-id--NET_INCOME,
  &.budget-vs-actual .row_type--TOTAL[data-last-row],
  &.cash-flow .row-id--CASH_END_PERIOD,
  .row_type--TOTAL.row-id--ASSETS,
  .row_type--TOTAL.row-id--LIABILITY_EQUITY {
    /* Keep a two-pixel gap even when the virtual row sits between pixels. */
    &::after {
      content: '';
      position: absolute;
      inset: auto 0 0;
      height: 4px;
      box-sizing: border-box;
      border-block: 1px solid var(--color-datatable-constrant-cell-border);
      pointer-events: none;
    }
  }

  .no-results {
    padding: 18px 20px;
    color: var(--color-datatable-no-results-text);
    font-size: 14px;
    text-align: center;
    border-bottom: 1px solid #ddd;

    .${NS}-dark & {
      border-bottom-color: var(--color-dark-gray5);
    }
  }
`;
