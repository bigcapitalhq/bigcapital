import { Classes, Intent, Menu, MenuItem, Tag } from '@blueprintjs/core';
import {
  ChartLineIcon,
  EyeIcon,
  PencilIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import { createColumnHelper } from '@tanstack/react-table';
import React from 'react';
import intl from 'react-intl-universal';
import { BUDGET_TYPES } from '../constants';
import type { Budget } from '@bigcapital/sdk-ts';
import type { BP_TableFeatures } from '@bigcapitalhq/blueprintjs-react-table';
import { Can, Group } from '@/components';
import { MoneyDisplay } from '@/components/Money/MoneyDisplay';
import {
  AbilitySubject,
  BudgetAction,
  ReportsAction,
} from '@/constants/abilityOption';
import { safeCallback } from '@/utils';

/**
 * The budget transformer supplies the formatted total outside the SDK schema.
 */
export type BudgetTableRow = Budget & {
  formattedTotalBudgetAmount?: string;
};

interface BudgetActionsMenuPayload {
  onDelete: (budget: BudgetTableRow) => void;
  onViewDetails: (budget: BudgetTableRow) => void;
  onEdit: (budget: BudgetTableRow) => void;
  onRunBudgetReport: (budget: BudgetTableRow) => void;
}

interface BudgetActionsMenuProps {
  row: { original: BudgetTableRow };
  payload: BudgetActionsMenuPayload;
}

/**
 * Budget row actions menu.
 */
export function BudgetActionsMenu({
  row: { original },
  payload: { onDelete, onViewDetails, onEdit, onRunBudgetReport },
}: BudgetActionsMenuProps) {
  return (
    <Menu>
      <Can I={BudgetAction.View} a={AbilitySubject.Budget}>
        <MenuItem
          icon={<EyeIcon />}
          text={intl.get('budget.view')}
          onClick={safeCallback(onViewDetails, original)}
        />
      </Can>
      <Can I={BudgetAction.Edit} a={AbilitySubject.Budget}>
        <MenuItem
          icon={<PencilIcon />}
          text={intl.get('budget.edit')}
          onClick={safeCallback(onEdit, original)}
        />
      </Can>
      <Can I={ReportsAction.READ_BUDGET_VS_ACTUAL} a={AbilitySubject.Report}>
        <MenuItem
          icon={<ChartLineIcon />}
          text={intl.get('budget_vs_actual_report')}
          onClick={safeCallback(onRunBudgetReport, original)}
        />
      </Can>
      <Can I={BudgetAction.Delete} a={AbilitySubject.Budget}>
        <MenuItem
          icon={<TrashIcon />}
          text={intl.get('budget.delete')}
          intent={Intent.DANGER}
          onClick={safeCallback(onDelete, original)}
        />
      </Can>
    </Menu>
  );
}

const column = createColumnHelper<BP_TableFeatures, BudgetTableRow>();

/**
 * Retrieves the budgets table columns.
 */
export function useBudgetsTableColumns() {
  return React.useMemo(
    () =>
      column.columns([
        column.accessor('name', {
          id: 'name',
          header: intl.get('budget.col_name'),
          size: 220,
        }),
        column.accessor('budgetType', {
          header: intl.get('budget.col_type'),
          size: 100,
          enableSorting: false,
          cell: ({ getValue }) => {
            const budgetType = getValue();
            const types = budgetType
              ? [BUDGET_TYPES[budgetType]]
              : Object.values(BUDGET_TYPES);

            return (
              <Group spacing={4}>
                {types.map(({ label, tag }) => (
                  <Tag key={tag} minimal title={intl.get(label)}>
                    {tag}
                  </Tag>
                ))}
              </Group>
            );
          },
        }),
        column.accessor(
          (budget) => `${budget.formattedFromDate} – ${budget.formattedToDate}`,
          {
            id: 'from_date',
            header: intl.get('budget.col_period'),
            size: 200,
            meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
            enableSorting: false,
          },
        ),
        column.accessor('description', {
          id: 'description',
          header: intl.get('budget.col_description'),
          size: 240,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
          enableSorting: false,
        }),
        column.accessor('formattedTotalBudgetAmount', {
          id: 'total_budget',
          header: intl.get('budget.col_total'),
          size: 150,
          meta: { textAlign: 'right' },
          cell: ({ getValue }) => <MoneyDisplay>{getValue()}</MoneyDisplay>,
          enableSorting: false,
        }),
        column.accessor('formattedCreatedAt', {
          id: 'created_at',
          header: intl.get('budget.col_created_at'),
          size: 150,
          meta: { bodyCellInnerClassName: Classes.TEXT_MUTED },
        }),
      ]),
    [],
  );
}
