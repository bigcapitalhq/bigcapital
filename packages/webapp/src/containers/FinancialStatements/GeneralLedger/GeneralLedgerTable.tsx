import { isNegativeAmount } from '@bigcapital/utils';
import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import classNames from 'classnames';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { getReportRowTestId } from '../reportTestIds';
import { isAmountColumn, useGeneralLedgerTableColumns } from './dynamicColumns';
import { useGeneralLedgerContext } from './GeneralLedgerProvider';
import styles from './GeneralLedgerTable.module.scss';
import type { LedgerRow } from './dynamicColumns';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { FinancialSheet } from '@/components/FinancialSheet/FinancialSheet';
import { tableRowTypesToClassnames } from '@/utils';

const rowTestId = getReportRowTestId('general-ledger');

/** Keeps transactions, balances and nested accounts in their original order. */
const getSubRows = (row: LedgerRow) => row.children;

/** Names each account's disclosure button using the label in its date cell. */
const rowExpanderButtonProps: BP_TableProps<LedgerRow>['rowExpanderButtonProps'] =
  (row) => ({
    'aria-label': row.getValue('date'),
    'data-testId': 'expand-toggle',
  });

/** Styles ledger cells and hides the account summary while its details are open. */
const getCellProps: BP_TableProps<LedgerRow>['getCellProps'] = (cell) => {
  const { row, column } = cell;
  const isDate = column.id === 'date';
  const hideSummary = !isDate && row.getCanExpand() && row.getIsExpanded();
  const value = cell.getValue();

  return {
    'data-testId': isDate ? rowTestId(row) : undefined,
    title:
      !hideSummary && typeof value === 'string' && value ? value : undefined,
    className: classNames(tableRowTypesToClassnames(row), {
      [styles.hiddenSummary]: hideSummary,
      'is-negative-amount':
        isAmountColumn(column.id) && isNegativeAmount(value),
    }),
  };
};

/** Renders the General Ledger with expandable accounts and virtualized transaction rows. */
export function GeneralLedgerTable({ companyName }: { companyName: string }) {
  // General ledger context.
  const { generalLedger } = useGeneralLedgerContext();

  // General ledger table columns.
  const columns = useGeneralLedgerTableColumns(generalLedger?.table.columns);

  // Default expanded rows of the general ledger table.
  const accountCount = generalLedger?.table.rows.length ?? 0;
  const expandedRows = useMemo(
    /** Expand only the top-level accounts, leaving nested accounts collapsed. */
    () => {
      const expanded: Record<string, boolean> = {};
      for (let index = 0; index < accountCount; index++) {
        expanded[index] = true;
      }
      return expanded;
    },
    [accountCount],
  );

  if (!generalLedger) return null;

  const { table, meta } = generalLedger;

  return (
    <FinancialSheet
      companyName={companyName}
      sheetType={intl.get('general_ledger_sheet')}
      dateText={meta.formattedDateRange}
      fullWidth
    >
      <div className={styles.ledger}>
        <BlueprintTable<LedgerRow>
          key={String(accountCount)}
          htmlProps={{ id: 'general-ledger', className: 'table--finance' }}
          columns={columns}
          data={table.rows}
          getSubRows={getSubRows}
          initialExpandedRows={expandedRows}
          rowExpanderButtonProps={rowExpanderButtonProps}
          getCellProps={getCellProps}
          enableColumnResizing={false}
          enableRowHeader={false}
          selectionModes={[]}
          enableRowHover
          enableGhostCells
          autoHeight
          enableRowVirtualization
          rowHeight={28}
          overscanRowCount={2}
        />
        {table.rows.length === 0 && (
          <div className={styles.noResults}>
            {intl.get(
              'this_report_does_not_contain_any_data_between_date_period',
            )}
          </div>
        )}
      </div>
    </FinancialSheet>
  );
}
