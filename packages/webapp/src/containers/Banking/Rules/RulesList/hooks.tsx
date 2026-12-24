import { Classes, Intent, Tag } from '@blueprintjs/core';
import { createColumnHelper } from '@tanstack/react-table';
import { useMemo } from 'react';
import type { BankRuleResponse } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';

export type BankRuleTableRow = BankRuleResponse & {
  // Runtime-only fields injected by the server-side bank rules transformer
  // (not part of the generated SDK schema).
  conditionsFormatted: string;
  assignCategoryFormatted: string;
  assignAccountName: string;
};

const applyToTypeAccessor = (rule: BankRuleTableRow) => {
  return rule.applyIfTransactionType === 'deposit' ? (
    <Tag round intent={Intent.SUCCESS}>
      Deposits
    </Tag>
  ) : (
    <Tag round intent={Intent.DANGER}>
      Withdrawals
    </Tag>
  );
};

const conditionsAccessor = (rule: BankRuleTableRow) => (
  <span className={Classes.TEXT_MUTED} style={{ fontSize: 12 }}>
    {rule.conditionsFormatted}
  </span>
);

const applyToAccessor = (rule: BankRuleTableRow) => (
  <Tag intent={Intent.NONE} minimal>
    {rule.assignAccountName}
  </Tag>
);

const categorizeAsAccessor = (rule: BankRuleTableRow) => (
  <span className={Classes.TEXT_MUTED}>{rule.assignCategoryFormatted}</span>
);

const column = createColumnHelper<BP_TableFeatures, BankRuleTableRow>();

export const useBankRulesTableColumns = () => {
  return useMemo(
    () =>
      column.columns([
        column.accessor('applyIfTransactionType', {
          id: 'applyToType',
          header: 'Apply to',
          size: 150,
          cell: ({ row }) => applyToTypeAccessor(row.original),
        }),
        column.accessor('name', {
          id: 'name',
          header: 'Rule Name',
          size: 240,
        }),
        column.accessor('assignCategoryFormatted', {
          id: 'assignCategory',
          header: 'Categorize As',
          size: 250,
          cell: ({ row }) => categorizeAsAccessor(row.original),
        }),
        column.accessor('assignAccountName', {
          id: 'assignAccount',
          header: 'Apply To',
          size: 250,
          cell: ({ row }) => applyToAccessor(row.original),
        }),
        column.accessor('conditionsFormatted', {
          id: 'conditions',
          header: 'Conditions',
          size: 320,
          cell: ({ row }) => conditionsAccessor(row.original),
        }),
      ]),
    [],
  );
};
