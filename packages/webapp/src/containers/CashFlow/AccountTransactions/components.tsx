import { Intent, Menu, MenuItem, Tag } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import type { BankingTransactionResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { Icon } from '@/components';
import { FinancialLoadingBar } from '@/containers/FinancialStatements/FinancialLoadingBar';
import { safeCallback } from '@/utils';

export type AccountTransactionRow = BankingTransactionResponse;

interface ActionsMenuPayload {
  onUncategorize: (row: AccountTransactionRow) => void;
  onUnmatch: (row: AccountTransactionRow) => void;
}

interface ActionsMenuProps {
  row: { original: AccountTransactionRow };
  payload: ActionsMenuPayload;
}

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

export function ActionsMenu({
  payload: { onUncategorize, onUnmatch },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      {original.status === 'categorized' && (
        <MenuItem
          icon={<Icon icon="reader-18" />}
          text={'Uncategorize'}
          onClick={safeCallback(onUncategorize, original)}
        />
      )}
      {original.status === 'matched' && (
        <MenuItem
          text={'Unmatch'}
          icon={<Icon icon="unlink" iconSize={16} />}
          onClick={safeCallback(onUnmatch, original)}
        />
      )}
    </Menu>
  );
}

const column = createColumnHelper<BP_TableFeatures, AccountTransactionRow>();
const money = { textAlign: 'right', tabularNums: true } as const;

export function useAccountTransactionsColumns() {
  return useMemo(
    () =>
      column.columns([
        column.accessor('formattedDate', {
          id: 'date',
          header: intl.get('date'),
          size: 115,
        }),
        column.accessor('formattedTransactionType', {
          id: 'type',
          header: intl.get('type'),
          size: 155,
        }),
        column.accessor('transactionNumber', {
          id: 'transaction_number',
          header: 'Transaction #',
          size: 150,
        }),
        column.accessor('referenceNumber', {
          id: 'reference_number',
          header: 'Ref.#',
          size: 130,
        }),
        column.accessor('formattedStatus', {
          id: 'status',
          header: intl.get('status'),
          size: 120,
          cell: ({ row, getValue }) => (
            <Tag
              intent={
                row.original.status === 'categorized' ||
                row.original.status === 'matched'
                  ? Intent.SUCCESS
                  : Intent.NONE
              }
              minimal={row.original.status === 'manual'}
            >
              {getValue()}
            </Tag>
          ),
        }),
        column.accessor('formattedDeposit', {
          id: 'deposit',
          header: intl.get('banking.label.deposit'),
          size: 125,
          meta: money,
        }),
        column.accessor('formattedWithdrawal', {
          id: 'withdrawal',
          header: intl.get('banking.label.withdrawal'),
          size: 135,
          meta: money,
        }),
        column.accessor('formattedRunningBalance', {
          id: 'running_balance',
          header: intl.get('banking.label.running_balance'),
          size: 160,
          meta: money,
        }),
      ]),
    [],
  );
}
