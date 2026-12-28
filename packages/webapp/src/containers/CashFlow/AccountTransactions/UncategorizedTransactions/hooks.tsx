import {
  Checkbox,
  Intent,
  PopoverInteractionKind,
  Position,
  Tag,
  Tooltip,
} from '@blueprintjs/core';
import { ArrowRightIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import {
  bankFeedReferenceColumn,
  createBankFeedColumns,
} from '../components/bankFeedColumns';
import styles from './AccountTransactionsUncategorizedTable.module.scss';
import type { UncategorizedTransactionResponse } from '@bigcapital/sdk-ts';
import type { BP_TableProps } from '@bigcapitalhq/blueprintjs-react-table';
import { Box } from '@/components';
import {
  useAddTransactionsToCategorizeSelected,
  useIsTransactionToCategorizeSelected,
  useRemoveTransactionsToCategorizeSelected,
} from '@/hooks/state/banking';

/**
 * `UncategorizedTransactionResponse` SDK type is loosely defined (OpenAPI
 * response schema is empty). Surface fields the runtime actually sends.
 */
export type UncategorizedTransactionRow = UncategorizedTransactionResponse & {
  id: number;
  date: string;
  deposit: number;
  withdrawal: number;
  isRecognized?: boolean;
  assignedCategoryFormatted?: string;
  assignedAccountName?: string;
  formattedDate?: string;
  formattedDepositAmount?: string;
  formattedWithdrawalAmount?: string;
  referenceNo?: string;
  description?: string;
  payee?: string;
};

/**
 * Shows a recognized transaction's category and account in a tooltip.
 */
function statusAccessor(transaction: UncategorizedTransactionRow) {
  return transaction.isRecognized ? (
    <Tooltip
      interactionKind={PopoverInteractionKind.HOVER}
      position={Position.RIGHT}
      content={
        <Box>
          <span>{transaction.assignedCategoryFormatted}</span>
          <ArrowRightIcon
            color={'#8F99A8'}
            size={12}
            style={{ marginLeft: 8, marginRight: 8 }}
          />
          <span>{transaction.assignedAccountName}</span>
        </Box>
      }
    >
      <Box>
        <Tag intent={Intent.SUCCESS} interactive>
          Recognized
        </Tag>
      </Box>
    </Tooltip>
  ) : null;
}

interface TransactionSelectCheckboxProps {
  transactionId: number;
}

/**
 * Toggles one transaction in the multi-categorization panel.
 */
function TransactionSelectCheckbox({
  transactionId,
}: TransactionSelectCheckboxProps) {
  const addTransactionsToCategorizeSelected =
    useAddTransactionsToCategorizeSelected();

  const removeTransactionsToCategorizeSelected =
    useRemoveTransactionsToCategorizeSelected();

  const isTransactionSelected =
    useIsTransactionToCategorizeSelected(transactionId);

  /**
   * Adds or removes this transaction without changing the bulk exclusion selection.
   */
  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    event.target.checked
      ? addTransactionsToCategorizeSelected(transactionId)
      : removeTransactionsToCategorizeSelected(transactionId);
  };

  return (
    <Checkbox
      large
      aria-label={`Categorize transaction ${transactionId}`}
      checked={isTransactionSelected}
      onChange={handleChange}
      className={styles.categorizeCheckbox}
    />
  );
}

/**
 * Retrieves the account's uncategorized transaction columns.
 */
export function useAccountUncategorizedTransactionsColumns() {
  return React.useMemo<BP_TableProps<UncategorizedTransactionRow>['columns']>(
    /**
     * Adds the reference, recognition status and optional categorization checkbox.
     */
    () => [
      ...createBankFeedColumns<UncategorizedTransactionRow>([
        bankFeedReferenceColumn,
        {
          accessorKey: 'isRecognized',
          id: 'status',
          header: intl.get('status'),
          size: 120,
          /**
           * Shows the category hint for a recognized transaction.
           */
          cell: ({ row }) => statusAccessor(row.original),
        },
      ]),
      {
        id: 'categorize_include',
        size: 40,
        enableResizing: false,
        meta: { textAlign: 'center' },
        /**
         * Selects a transaction for the open categorization panel.
         */
        cell: ({ row }) => (
          <TransactionSelectCheckbox transactionId={row.original.id} />
        ),
      },
    ],
    [],
  );
}
