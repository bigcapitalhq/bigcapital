import { isNegativeAmount } from '@bigcapital/utils';
import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { functionalUpdate } from '@tanstack/react-table';
import classNames from 'classnames';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { getReportCellTestId, getReportRowTestId } from '../reportTestIds';
import { useFinancialReportSorting } from '../useReportSorting';
import { useTrialBalanceSheetTableColumns } from './hooks';
import { useTrialBalanceSheetContext } from './TrialBalanceProvider';
import type { TrialBalanceRow } from './dynamicColumns';
import { FinancialSheet } from '@/components';
import { DASHBOARD_ROW_EXPANDER_ICON_PROPS } from '@/components/Datatable/blueprintTable';
import { NS } from '@/constants/classes';
import { tableRowTypesToClassnames } from '@/utils';

const rowTestId = getReportRowTestId('trial-balance');
const cellTestId = getReportCellTestId('trial-balance');

interface TrialBalanceSheetTableProps {
  companyName: string;
}

/**
 * Trial Balance sheet data table.
 */
export function TrialBalanceSheetTable({
  companyName,
}: TrialBalanceSheetTableProps) {
  // Trial balance sheet context.
  const { trialBalanceSheet, pageQuery, setPageQuery } =
    useTrialBalanceSheetContext();
  const { table, meta, query } = trialBalanceSheet ?? {};

  // Trial balance sheet table columns.
  const columns = useTrialBalanceSheetTableColumns();

  // Trial balance sheet backend columns sorting.
  const { initialSortBy, handleFetchData } = useFinancialReportSorting({
    pageQuery,
    setPageQuery,
  });

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('trial_balance_sheet')}
      dateText={meta?.formattedDateRange}
      basis={query?.basis}
    >
      <TrialBalanceDataTable>
        <BlueprintTable<TrialBalanceRow>
          htmlProps={{ className: 'table--finance' }}
          columns={columns}
          data={table?.rows ?? []}
          getRowId={(row) => String(row.id)}
          getSubRows={(row) => row.children}
          autoResetExpanded={false}
          rowExpanderIconProps={DASHBOARD_ROW_EXPANDER_ICON_PROPS}
          rowExpanderButtonProps={(row) => ({
            'aria-label': row.getValue<string>('account'),
          })}
          enableSorting
          manualSorting
          enableMultiSort={false}
          state={{ sorting: initialSortBy }}
          onSortingChange={(update) =>
            handleFetchData({ sortBy: functionalUpdate(update, initialSortBy) })
          }
          getCellProps={(cell) => ({
            className: classNames(tableRowTypesToClassnames(cell.row), {
              'is-negative-amount':
                cell.column.id !== 'account' &&
                isNegativeAmount(cell.getValue()),
            }),
            'data-testid':
              cell.column.id === 'account'
                ? rowTestId(cell.row)
                : cellTestId(cell.row, cell),
          })}
          enableRowHeader={false}
          enableColumnResizing={false}
          autoHeight
          enableRowVirtualization
          rowHeight={32}
        />
        {!table?.rows.length && (
          <div className="no-results" role="status">
            {intl.get('there_is_no_results_in_the_table')}
          </div>
        )}
      </TrialBalanceDataTable>
    </FinancialSheet>
  );
}

const TrialBalanceDataTable = styled.div`
  .table--finance {
    --bp6-table-inset-border-bottom-default: inset 0 0 0 0;
    --bp6-table-inset-border-right-default: inset 0 0 0 0;
    --bp6-table-dark-cell-text-color: var(--color-light-gray1);
    color: #252a31;
  }

  .row_type--TOTAL {
    --bp6-table-dark-cell-text-color: var(--color-light-gray4);
    font-weight: 500;
    color: #000;
    border-top: 1px solid var(--color-datatable-constrant-cell-border);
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
