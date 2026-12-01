import { FormGroup } from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import styles from '../BudgetForm/BudgetFormHeaderFields.module.scss';
import { BUDGET_TYPES } from '../constants';
import { useBudgetDetailsContext } from './BudgetDetailsProvider';
import { PageForm, Stack } from '@/components';

/**
 * Budget details read-only header fields.
 */
function BudgetDetailsHeaderFields() {
  const { budget } = useBudgetDetailsContext();

  if (!budget) {
    return null;
  }

  const budgetTypeLabel = budget.budgetType
    ? intl.get(BUDGET_TYPES[budget.budgetType].label)
    : intl.get('budget.type.mixed');

  return (
    <Stack spacing={18} flex={1} className={styles.root}>
      {/* ----------- Name ----------- */}
      <FormGroup label={intl.get('budget.form.name')} inline>
        <div>{budget.name}</div>
      </FormGroup>

      {/* ----------- Description ----------- */}
      <FormGroup label={intl.get('budget.form.description')} inline>
        <div>{budget.description || '-'}</div>
      </FormGroup>

      {/* ----------- Budget type ----------- */}
      <FormGroup label={intl.get('budget.form.budget_type')} inline>
        <div>{budgetTypeLabel}</div>
      </FormGroup>

      {/* ----------- Start and end dates ----------- */}
      <div className={styles.dateRow}>
        <FormGroup label={intl.get('budget.form.start_date')} inline>
          <div>{budget.formattedFromDate}</div>
        </FormGroup>

        <FormGroup label={intl.get('budget.form.end_date')} inline>
          <div>{budget.formattedToDate}</div>
        </FormGroup>
      </div>
    </Stack>
  );
}

/**
 * Budget details header.
 */
export function BudgetDetailsHeader() {
  return (
    <PageForm.Header>
      <BudgetDetailsHeaderFields />
    </PageForm.Header>
  );
}
