import { Intent, MenuItem } from '@blueprintjs/core';
import { CaretRightIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import type { ExpenseTableRow } from './ExpensesLanding/components';
import { T, TextStatus } from '@/components';
import { AbilitySubject, ExpenseAction } from '@/constants/abilityOption';
import { NS } from '@/constants/classes';
import { DRAWERS } from '@/constants/drawers';
import { RESOURCES_TYPES } from '@/constants/resourcesTypes';
import {
  withDrawerActions,
  WithDrawerActionsProps,
} from '@/containers/Drawer/withDrawerActions';

interface ExpenseUniversalSearchItemSelectProps extends WithDrawerActionsProps {
  resourceType: string;
  resourceId: number;
  onAction?: () => void;
}

/**
 * Universal search expense item select action.
 */
function ExpenseUniversalSearchItemSelectComponent({
  // #ownProps
  resourceType,
  resourceId,
  onAction,

  // #withDrawerActions
  openDrawer,
}: ExpenseUniversalSearchItemSelectProps) {
  if (resourceType === RESOURCES_TYPES.EXPENSE) {
    openDrawer(DRAWERS.EXPENSE_DETAILS, { expenseId: resourceId });
    onAction && onAction();
  }
  return null;
}

export const ExpenseUniversalSearchItemSelect = withDrawerActions(
  ExpenseUniversalSearchItemSelectComponent,
);

interface ExpenseUniversalSearchItemData {
  id: number;
  text: string;
  reference: ExpenseTableRow;
}

interface ExpenseUniversalSearchItemActions {
  handleClick: () => void;
  modifiers: { active: boolean };
  query: string;
}

/**
 * Expense universal search item renderer.
 */
export function ExpenseUniversalSearchItem(
  item: ExpenseUniversalSearchItemData,
  { handleClick, modifiers }: ExpenseUniversalSearchItemActions,
) {
  const { reference } = item;
  const subParts = [reference.referenceNo, reference.paymentAccount?.name]
    .filter(Boolean)
    .join(' · ');

  return (
    <MenuItem
      active={modifiers.active}
      text={
        <div>
          <div>{item.text}</div>
          <span className={`${NS}-text-muted`}>
            {subParts}
            {subParts && reference.formattedDate ? (
              <>
                {' '}
                <CaretRightIcon />{' '}
              </>
            ) : null}
            {reference.formattedDate}
          </span>
        </div>
      }
      labelElement={
        <>
          <div className="amount">{reference.formattedAmount}</div>
          <TextStatus
            intent={reference.isPublished ? Intent.SUCCESS : Intent.WARNING}
          >
            <T id={reference.isPublished ? 'published' : 'draft'} />
          </TextStatus>
        </>
      }
      onClick={handleClick}
      className={'universal-search__item--expense'}
    />
  );
}

const expensesToSearch = (expense: ExpenseTableRow) => ({
  id: expense.id,
  text:
    expense.description ||
    expense.referenceNo ||
    expense.paymentAccount?.name ||
    `#${expense.id}`,
  reference: expense,
});

export const universalSearchExpenseBind = () => ({
  resourceType: RESOURCES_TYPES.EXPENSE,
  optionItemLabel: intl.get('expenses'),
  selectItemAction: ExpenseUniversalSearchItemSelect,
  itemRenderer: ExpenseUniversalSearchItem,
  itemSelect: expensesToSearch,
  permission: {
    ability: ExpenseAction.View,
    subject: AbilitySubject.Expense,
  },
});
