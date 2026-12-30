import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { Button, Spinner } from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import { useAccountDrawerContext } from './AccountDrawerProvider';
import { AccountDrawerTableHeader } from './AccountDrawerTableHeader';
import { AccountDrawerTableOptionsProvider } from './AccountDrawerTableOptionsProvider';
import { useAccountReadEntriesTable } from './utils';
import { Card } from '@/components';
import { getRowId } from '@/components/Datatable/blueprintTable';

/**
 * Shows the account's transaction history with a currency switch and infinite scrolling.
 */
export function AccountDrawerTable() {
  const { accountId, transactions, transactionsQuery } =
    useAccountDrawerContext();

  /** Retries the failed request without discarding any previously loaded pages. */
  const retryTransactions = () => {
    if (transactionsQuery.isFetchNextPageError) {
      void transactionsQuery.fetchNextPage({ cancelRefetch: false });
    } else {
      void transactionsQuery.refetch();
    }
  };

  // Use the application's localized retry action for initial and later page failures.
  const retryButton = transactionsQuery.isError && (
    <Button
      variant="minimal"
      size="small"
      intent="danger"
      title={intl.get('something_went_wrong')}
      text={intl.get('report.retry')}
      onClick={retryTransactions}
    />
  );

  // Keep page loading feedback beside the currency switch so the table height stays fixed.
  const pageStatus = transactionsQuery.isFetchingNextPage ? (
    <Spinner size={14} />
  ) : (
    retryButton
  );

  return (
    <Card className="card-transactions">
      <AccountDrawerTableOptionsProvider>
        <AccountDrawerTableHeader>
          {transactions.length > 0 && pageStatus}
        </AccountDrawerTableHeader>
        <AccountDrawerDataTable key={accountId} />

        {transactions.length === 0 && (
          <div className="account-drawer__no-transactions">
            {retryButton || intl.get('there_is_no_results_in_the_table')}
          </div>
        )}
      </AccountDrawerTableOptionsProvider>
    </Card>
  );
}

/** Scrolls the transaction rows within the space left by the drawer controls. */
function AccountDrawerDataTable() {
  const { transactions, transactionsQuery } = useAccountDrawerContext();

  // Account read-only entries table columns and rows.
  const { columns, data } = useAccountReadEntriesTable(transactions);

  return (
    <BlueprintTable
      htmlProps={{
        className: 'table--finance',
        role: 'region',
        'aria-label': intl.get('transactions'),
        'aria-busy': transactionsQuery.isFetchingNextPage,
      }}
      columns={columns}
      data={data}
      getRowId={getRowId}
      enableRowVirtualization
      overscanRowCount={5}
      enableColumnResizing={false}
      enableRowHeader={false}
      enableSorting
      enableRowHover
      selectionModes={[]}
      rowHeight={35}
      enableGhostCells
    />
  );
}
