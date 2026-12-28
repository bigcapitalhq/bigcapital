import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { useAccountTransactionsContext } from '../AccountTransactionsProvider';
import { AccountTransactionsCard } from '../UncategorizedTransactions/AccountTransactionsCard';
import { BankFeedBulkAction } from './BankFeedBulkAction';
import styles from './BankFeedTable.module.scss';
import type {
  BP_RowData,
  BP_TableProps,
} from '@bigcapitalhq/blueprintjs-react-table';
import type { ReactElement, ReactNode } from 'react';
import { MaterialProgressBar } from '@/components';
import {
  onCellDetailClick,
  TABLE_LOADING_OPTIONS,
} from '@/components/Datatable/blueprintTable';
import { isSmallTableSize, TABLES } from '@/constants/tables';
import { useMemorizedColumnsWidths } from '@/hooks';

const feedTables = {
  all: TABLES.CASHFLOW_Transactions,
  uncategorized: TABLES.UNCATEGORIZED_BANK_TRANSACTION,
  // Recognized keeps the sizing key it previously shared with Excluded.
  recognized: TABLES.UNCATEGORIZED_ACCOUNT_TRANSACTIONS,
  excluded: TABLES.EXCLUDED_BANK_TRANSACTIONS,
  pending: TABLES.PENDING_BANK_TRANSACTIONS,
};

type BankFeedTableProps<T extends BP_RowData> = Pick<
  BP_TableProps<T>,
  | 'columns'
  | 'data'
  | 'getRowId'
  | 'columnVisibility'
  | 'enableRowSelection'
  | 'rowSelection'
  | 'onRowSelectionChange'
> & {
  feed: keyof typeof feedTables;
  loading: boolean;
  fetching: boolean;
  noResults: ReactNode;
  selectedTransactionIds?: number[];
  onTransactionClick?: (transaction: T) => void;
  renderMenu?: (row: { original: T }) => ReactElement | null;
};

/**
 * Displays a bank feed in a full-height finance card with page-based virtual scrolling.
 */
export function BankFeedTable<T extends BP_RowData>({
  feed,
  loading,
  fetching,
  noResults,
  selectedTransactionIds,
  onTransactionClick,
  renderMenu,
  ...tableProps
}: BankFeedTableProps<T>) {
  const { cashflowTransactionsSettings } = useAccountTransactionsContext();
  const compact = isSmallTableSize(cashflowTransactionsSettings?.tableSize);
  const rowLabelColumn = feed === 'all' ? 'transaction_number' : 'description';

  // Remember column widths in local storage, independently for each feed.
  const [columnSizing, setColumnSizing] = useMemorizedColumnsWidths(
    feedTables[feed],
  );

  /**
   * Keeps the categorization checkbox independent of ordinary cell clicks.
   */
  const getCellProps: BP_TableProps<T>['getCellProps'] = ({ column, row }) => {
    if (column.id === 'categorize_include') return;
    return {
      className: onTransactionClick ? styles.transactionCell : undefined,
      'data-testId':
        column.id === rowLabelColumn ? `${feed}-transaction-row` : undefined,
      onClick: onTransactionClick
        ? onCellDetailClick(
            /**
             * Opens the clicked transaction or adds it to the current categorization.
             */
            () => onTransactionClick(row.original),
          )
        : undefined,
    };
  };

  /**
   * Targets the transaction under the pointer, independent of checked rows.
   */
  const bodyContextMenuRenderer: BP_TableProps<T>['bodyContextMenuRenderer'] = (
    context,
  ) => {
    const row = context.getTargetRow();
    return row && renderMenu?.(row);
  };

  return (
    <AccountTransactionsCard
      className={styles.card}
      data-testId={`${feed}-transactions-card`}
    >
      {!!selectedTransactionIds?.length &&
        feed !== 'recognized' &&
        feed !== 'pending' && (
          <BankFeedBulkAction feed={feed} ids={selectedTransactionIds} />
        )}
      {fetching && !loading && <MaterialProgressBar />}
      <BlueprintTable<T>
        {...tableProps}
        htmlProps={{ className: 'table--finance' }}
        state={{ columnSizing }}
        onColumnSizingChange={setColumnSizing}
        enableSorting
        enableRowHeader={false}
        showRowSelectionCheckboxes={!!tableProps.onRowSelectionChange}
        rowSelectionColumnWidth={45}
        selectionModes={[]}
        enableRowHover
        getCellProps={getCellProps}
        bodyContextMenuRenderer={bodyContextMenuRenderer}
        enableBodyContextMenu={!!renderMenu && !fetching}
        loadingOptions={loading ? TABLE_LOADING_OPTIONS : undefined}
        // Virtualize against the page so the next-page observer stays below the list.
        autoHeight
        enableRowVirtualization
        rowHeight={compact ? 34 : 40}
        enableGhostCells
      />
      {!loading && tableProps.data.length === 0 && (
        <div className={styles.noResults}>{noResults}</div>
      )}
    </AccountTransactionsCard>
  );
}
