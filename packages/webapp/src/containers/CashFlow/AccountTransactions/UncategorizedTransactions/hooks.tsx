import {
  Checkbox,
  Intent,
  PopoverInteractionKind,
  Position,
  Tag,
  Tooltip,
} from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import { statementColumns } from '../components/statementColumns';
import styles from './AccountTransactionsUncategorizedTable.module.scss';
import type { StatementTransaction } from '../components/statementColumns';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { Box, Icon } from '@/components';
import {
  useAddTransactionsToCategorizeSelected,
  useIsTransactionToCategorizeSelected,
  useRemoveTransactionsToCategorizeSelected,
} from '@/hooks/state/banking';

/**
 * `UncategorizedTransactionResponse` SDK type is loosely defined (OpenAPI
 * response schema is empty). Surface fields the runtime actually sends.
 */
export type UncategorizedTransactionRow = StatementTransaction & {
  id?: number | null;
  isRecognized?: boolean;
  assignedCategoryFormatted?: string;
  assignedAccountName?: string;
};

function statusAccessor(transaction: UncategorizedTransactionRow) {
  return transaction.isRecognized ? (
    <Tooltip
      interactionKind={PopoverInteractionKind.HOVER}
      position={Position.RIGHT}
      content={
        <Box>
          <span>{transaction.assignedCategoryFormatted}</span>
          <Icon
            icon={'arrowRight'}
            color={'#8F99A8'}
            iconSize={12}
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

function TransactionSelectCheckbox({
  transactionId,
}: TransactionSelectCheckboxProps) {
  const addTransactionsToCategorizeSelected =
    useAddTransactionsToCategorizeSelected();

  const removeTransactionsToCategorizeSelected =
    useRemoveTransactionsToCategorizeSelected();

  const isTransactionSelected =
    useIsTransactionToCategorizeSelected(transactionId);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    event.target.checked
      ? addTransactionsToCategorizeSelected(transactionId)
      : removeTransactionsToCategorizeSelected(transactionId);
  };

  return (
    <Checkbox
      large
      aria-label="Include in categorization"
      checked={isTransactionSelected}
      onChange={handleChange}
      className={styles.categorizeCheckbox}
    />
  );
}

const column = createColumnHelper<
  BP_TableFeatures,
  UncategorizedTransactionRow
>();

export function useAccountUncategorizedTransactionsColumns(
  enableMultipleCategorization: boolean,
) {
  return React.useMemo(() => {
    const { details, reference, amounts } =
      statementColumns<UncategorizedTransactionRow>();
    return column.columns([
      ...details,
      reference,
      column.accessor((row) => (row.isRecognized ? 'Recognized' : ''), {
        id: 'status',
        header: intl.get('status'),
        size: 125,
        cell: ({ row }) => statusAccessor(row.original),
      }),
      ...amounts,
      ...(enableMultipleCategorization
        ? [
            column.display({
              id: 'categorize_include',
              size: 44,
              enableResizing: false,
              meta: { textAlign: 'center' },
              cell: ({ row }) =>
                row.original.id != null ? (
                  <TransactionSelectCheckbox transactionId={row.original.id} />
                ) : null,
            }),
          ]
        : []),
    ]);
  }, [enableMultipleCategorization]);
}
