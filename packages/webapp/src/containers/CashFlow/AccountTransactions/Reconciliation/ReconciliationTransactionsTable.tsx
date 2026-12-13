import { BP_Table as BlueprintTable } from '@bigcapitalhq/blueprintjs-react-table';
import '@bigcapitalhq/blueprintjs-react-table/styles.css';
import { Checkbox, Tag } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import styled, { css } from 'styled-components';
import {
  filterTransactions,
  getReconciliationTransactionStatusLabel,
} from './utils';
import type { ReconciliationTransactionFilter } from './utils';
import type { BankReconciliationTransactionResponse } from '@bigcapital/sdk-ts';
import type {
  BP_RowSelectionState,
  BP_TableFeatures,
} from '@bigcapitalhq/blueprintjs-react-table';
import { TABLE_LOADING_OPTIONS } from '@/components/Datatable/blueprintTable';
import { EmptyStatus } from '@/components/EmptyStatus/EmptyStatus';
import { NS } from '@/constants/classes';

interface ReconciliationTransactionsTableProps {
  transactions: BankReconciliationTransactionResponse[];
  selectedKeys: string[];
  filter: ReconciliationTransactionFilter;
  readOnly?: boolean;
  showStatus?: boolean;
  flush?: boolean;
  card?: boolean;
  isLoading?: boolean;
  onToggle?: (key: string) => void;
  onToggleAll?: (keys: string[], checked: boolean) => void;
}

const column = createColumnHelper<
  BP_TableFeatures,
  BankReconciliationTransactionResponse
>();

const statusIntent = {
  categorized: 'success',
  matched: 'primary',
  manual: 'none',
} as const;

// Keep the checkbox renderers mounted (and focused) when the workspace updates.
const SelectionActions = React.createContext<
  Pick<ReconciliationTransactionsTableProps, 'onToggle' | 'onToggleAll'>
>({});

const selectionColumn = column.display({
  id: 'selection',
  size: 42,
  enableResizing: false,
  meta: { textAlign: 'center' },
  header: function SelectAll({ table }) {
    const { onToggleAll } = React.useContext(SelectionActions);
    const allChecked = table.getIsAllRowsSelected();
    return (
      <Checkbox
        aria-label={intl.get('banking.reconciliation.select_all')}
        checked={allChecked}
        indeterminate={!allChecked && table.getIsSomeRowsSelected()}
        onChange={(event) =>
          onToggleAll?.(
            table.getRowModel().rows.map((row) => row.id),
            event.currentTarget.checked,
          )
        }
      />
    );
  },
  cell: function SelectTransaction({ row }) {
    const { onToggle } = React.useContext(SelectionActions);
    return (
      <Checkbox
        aria-label={intl.get('banking.reconciliation.select_transaction')}
        checked={row.getIsSelected()}
        onChange={() => onToggle?.(row.id)}
      />
    );
  },
});

function useTransactionColumns() {
  return React.useMemo(
    () =>
      column.columns([
        column.accessor('formattedDate', {
          id: 'date',
          header: intl.get('date'),
          size: 110,
        }),
        column.accessor('transactionTypeLabel', {
          id: 'type',
          header: intl.get('type'),
          size: 220,
          cell: ({ row, getValue }) => (
            <TypeCell>
              <span>
                {getValue() || intl.get('banking.reconciliation.unknown_type')}
              </span>
              {row.original.isPreviousOutstanding && (
                <Tag minimal intent="warning">
                  {intl.get('banking.reconciliation.previous_period')}
                </Tag>
              )}
            </TypeCell>
          ),
        }),
        column.accessor(
          (transaction) =>
            transaction.referenceNumber || transaction.transactionNumber || '—',
          {
            id: 'reference',
            header: intl.get('banking.reconciliation.reference'),
            size: 160,
          },
        ),
        column.accessor((transaction) => transaction.note || '—', {
          id: 'description',
          header: intl.get('description'),
          size: 220,
        }),
        column.accessor(
          (transaction) =>
            transaction.credit ? transaction.formattedCredit : '—',
          {
            id: 'payment',
            header: intl.get('banking.reconciliation.payment'),
            size: 140,
            meta: { textAlign: 'right', tabularNums: true },
          },
        ),
        column.accessor(
          (transaction) =>
            transaction.debit ? transaction.formattedDebit : '—',
          {
            id: 'deposit',
            header: intl.get('banking.label.deposit'),
            size: 140,
            meta: { textAlign: 'right', tabularNums: true },
          },
        ),
        column.accessor('status', {
          header: intl.get('status'),
          size: 110,
          cell: ({ getValue }) => (
            <Tag minimal intent={statusIntent[getValue()] ?? 'none'}>
              {getReconciliationTransactionStatusLabel(getValue())}
            </Tag>
          ),
        }),
        selectionColumn,
      ]),
    [],
  );
}

export function ReconciliationTransactionsTable({
  transactions,
  selectedKeys,
  filter,
  readOnly,
  showStatus = true,
  flush,
  card = true,
  isLoading,
  onToggle,
  onToggleAll,
}: ReconciliationTransactionsTableProps) {
  const rows = React.useMemo(
    () => filterTransactions(transactions, filter),
    [transactions, filter],
  );

  const columns = useTransactionColumns();
  const rowSelection = React.useMemo(() => {
    const selection: BP_RowSelectionState = {};
    if (readOnly) return selection;
    const selected = new Set(selectedKeys);
    for (const { key } of rows) {
      if (selected.has(key)) selection[key] = true;
    }
    return selection;
  }, [readOnly, rows, selectedKeys]);

  return (
    <TableWrap
      $flush={flush}
      $card={card}
      data-testId="reconciliation-transactions-table"
    >
      <SelectionActions.Provider value={{ onToggle, onToggleAll }}>
        <BlueprintTable<BankReconciliationTransactionResponse>
          columns={columns}
          data={rows}
          getRowId={(row) => row.key}
          rowSelection={rowSelection}
          columnVisibility={{ status: showStatus, selection: !readOnly }}
          enableRowHeader={false}
          enableGhostCells
          enableRowHover
          enableRowVirtualization={!readOnly}
          autoHeight
          rowHeight={36}
          selectionModes={[]}
          loadingOptions={isLoading ? TABLE_LOADING_OPTIONS : undefined}
          getCellProps={({ column }) =>
            column.id === 'date'
              ? { 'data-testId': 'reconciliation-transaction-row' }
              : undefined
          }
        />
      </SelectionActions.Provider>
      {!isLoading && rows.length === 0 && (
        <EmptyStatus
          title={intl.get('banking.reconciliation.empty_transactions')}
        />
      )}
    </TableWrap>
  );
}

const TableWrap = styled.div<{ $flush?: boolean; $card?: boolean }>`
  margin: ${({ $flush, $card }) => ($flush || !$card ? '0' : '12px 15px 0')};
  --bp6-table-header-background-color: var(--x-recon-table-header-background);
  --bp6-table-dark-header-background-color: var(
    --x-recon-table-header-background
  );
  --bp6-table-row-hover-background: var(--x-recon-table-row-hover);

  ${({ $card }) =>
    $card &&
    css`
      background: var(--color-bank-transactions-content-background);
      border: 2px solid var(--color-bank-transactions-content-border);
      border-radius: 10px;
      padding: 30px 18px;
    `}

  .${NS}-table-cell {
    align-content: center;
  }

  .${NS}-checkbox {
    margin: 0;
    pointer-events: auto;
  }

  @media print {
    body.is-printing-reconciliation & {
      --bp6-table-dark-background-color: var(--x-recon-surface);
      --bp6-table-dark-cell-background-color: var(--x-recon-surface);
      --bp6-table-dark-cell-border-color: var(--x-recon-border);
      --bp6-table-dark-cell-text-color: var(--x-recon-text);
      --bp6-table-dark-column-header-text-color: var(--x-recon-text);

      /* Fit the six read-only columns inside the detail page's 16mm margins. */
      zoom: 0.8;
      padding: 0;
      border: 0;

      .${NS}-table-resize-guides, .${NS}-table-resize-handle-target {
        display: none;
      }
    }
  }
`;

const TypeCell = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;

  > span:first-child {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .${NS}-tag {
    flex-shrink: 0;
  }
`;
