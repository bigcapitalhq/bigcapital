import {
  Classes,
  Intent,
  Menu,
  MenuItem,
  Tag,
  Tooltip,
} from '@blueprintjs/core';
import { FileLinesIcon, LinkSlashIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import { bankFeedReferenceColumn } from './components/bankFeedColumns';
import type { BankingTransactionResponse } from '@bigcapital/sdk-ts';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { Group } from '@/components';
import { FinancialLoadingBar } from '@/containers/FinancialStatements/FinancialLoadingBar';
import { safeCallback } from '@/utils';

// Manual ledger entries have no feed ID even though the SDK declares a number.
export type AccountTransactionRow = Omit<
  BankingTransactionResponse,
  'uncategorizedTransactionId'
> & {
  uncategorizedTransactionId: number | null;
};

interface ActionsMenuPayload {
  onUncategorize: (row: AccountTransactionRow) => void;
  onUnmatch: (row: AccountTransactionRow) => void;
}

interface ActionsMenuProps {
  row: { original: AccountTransactionRow };
  payload: ActionsMenuPayload;
}

/**
 * Shows account-level loading progress above the register.
 */
export function AccountTransactionsLoadingBar() {
  const {
    isBankAccountMetaSummaryFetching,
    isCurrentAccountFetching,
    isCashFlowAccountsFetching,
  } = useAccountTransactionsContext();

  const isLoading =
    isCashFlowAccountsFetching ||
    isCurrentAccountFetching ||
    isBankAccountMetaSummaryFetching;

  if (isLoading) {
    return <FinancialLoadingBar />;
  }
  return null;
}

/**
 * Offers the action that reverses the current bank feed link.
 */
export function ActionsMenu({
  payload: { onUncategorize, onUnmatch },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      {original.status === 'categorized' && (
        <MenuItem
          icon={<FileLinesIcon />}
          text={intl.get('cash_flow_transaction.uncategorize')}
          onClick={safeCallback(onUncategorize, original)}
        />
      )}
      {original.status === 'matched' && (
        <MenuItem
          text={intl.get('cash_flow_transaction.unmatch')}
          icon={<LinkSlashIcon />}
          onClick={safeCallback(onUnmatch, original)}
        />
      )}
    </Menu>
  );
}

/**
 * Shows the ledger line's reconciliation tag before the bank feed status.
 */
function allTransactionsStatusAccessor(transaction: AccountTransactionRow) {
  const { isReconciled, status } = transaction;
  const linked = status === 'categorized' || status === 'matched';
  const label = intl.get(
    isReconciled
      ? 'report.reconciliation_status.reconciled'
      : 'report.reconciliation_status.unreconciled',
  );

  return (
    <Group spacing={6} noWrap>
      <Tooltip content={label}>
        <Tag
          minimal
          intent={isReconciled ? Intent.SUCCESS : Intent.WARNING}
          aria-label={label}
        >
          {isReconciled ? 'R' : 'U'}
        </Tag>
      </Tooltip>
      <Tag
        intent={linked ? Intent.SUCCESS : Intent.NONE}
        minimal={status === 'categorized' || status === 'manual'}
      >
        {transaction.formattedStatus}
      </Tag>
    </Group>
  );
}

/**
 * Retrieves the account transactions table columns.
 */
export function useAccountTransactionsColumns() {
  return React.useMemo<BP_TableProps<AccountTransactionRow>['columns']>(
    /**
     * Sorts the register by raw dates and amounts while displaying the server's formatting.
     */
    () => [
      {
        accessorKey: 'date',
        header: intl.get('date'),
        size: 120,
        /**
         * Displays the configured transaction date format.
         */
        cell: ({ row }) => row.original.formattedDate,
      },
      {
        id: 'type',
        accessorKey: 'formattedTransactionType',
        header: intl.get('type'),
        size: 140,
      },
      {
        id: 'transaction_number',
        accessorKey: 'transactionNumber',
        header: 'Transaction #',
        size: 150,
        meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
      },
      {
        ...bankFeedReferenceColumn,
        accessorKey: 'referenceNumber',
      },
      {
        accessorKey: 'status',
        header: intl.get('status'),
        size: 150,
        /**
         * Keeps both tags separate from the sortable feed status.
         */
        cell: ({ row }) => allTransactionsStatusAccessor(row.original),
      },
      {
        accessorKey: 'deposit',
        header: intl.get('banking.label.deposit'),
        size: 140,
        meta: { textAlign: 'right', tabularNums: true },
        /**
         * Shows the formatted deposit or a blank for withdrawals.
         */
        cell: ({ row }) => row.original.formattedDeposit,
      },
      {
        accessorKey: 'withdrawal',
        header: intl.get('banking.label.withdrawal'),
        size: 150,
        meta: { textAlign: 'right', tabularNums: true },
        /**
         * Shows the formatted withdrawal or a blank for deposits.
         */
        cell: ({ row }) => row.original.formattedWithdrawal,
      },
      {
        id: 'running_balance',
        accessorKey: 'runningBalance',
        header: intl.get('banking.label.running_balance'),
        size: 185,
        meta: { textAlign: 'right', tabularNums: true },
        /**
         * Preserves the balance calculated for this posting in ledger order.
         */
        cell: ({ row }) => row.original.formattedRunningBalance,
      },
    ],
    [],
  );
}
