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
import type { BankFeedAction } from '../transactionActions';
import type { BankingTransactionResponse } from '@bigcapital/sdk-ts';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { Group } from '@/components';
import { BankUpdateButton } from '@/containers/Banking/BankUpdate/BankUpdateButton';
import { FinancialLoadingBar } from '@/containers/FinancialStatements/FinancialLoadingBar';
import { safeCallback } from '@/utils';

// Manual ledger entries have a null feed ID in the register response.
export type AccountTransactionRow = BankingTransactionResponse;

interface ActionsMenuProps {
  action: BankFeedAction;
  onUncategorize: (id: number) => void;
  /** Removes the match for the selected feed entry. */
  onUnmatch: (id: number) => void;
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
  action,
  onUncategorize,
  onUnmatch,
}: ActionsMenuProps) {
  return (
    <Menu>
      {action.type === 'uncategorize' && (
        <MenuItem
          icon={<FileLinesIcon />}
          text={intl.get('cash_flow_transaction.uncategorize')}
          onClick={safeCallback(onUncategorize, action.id)}
        />
      )}
      {action.type === 'unmatch' && (
        <MenuItem
          text={intl.get('cash_flow_transaction.unmatch')}
          icon={<LinkSlashIcon />}
          onClick={safeCallback(onUnmatch, action.id)}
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
      {transaction.hasBankUpdate &&
        transaction.uncategorizedTransactionId != null && (
          <BankUpdateButton id={transaction.uncategorizedTransactionId} badge />
        )}
    </Group>
  );
}

/**
 * Retrieves the account transactions table columns.
 */
export function useAccountTransactionsColumns(hasBankUpdates: boolean) {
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
        size: hasBankUpdates ? 280 : 150,
        minSize: hasBankUpdates ? 260 : undefined,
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
    [hasBankUpdates],
  );
}
