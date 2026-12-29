import { FormGroup, Position, SegmentedControl } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import { ErrorMessage, useField } from 'formik';
import React from 'react';
import intl from 'react-intl-universal';
import { BUDGET_TYPES } from '../constants';
import styles from './BudgetFormHeaderFields.module.scss';
import { useBudgetFormContext } from './BudgetFormProvider';
import type { BudgetType } from '@bigcapital/sdk-ts';
import {
  FDateInput,
  FFormGroup,
  FInputGroup,
  FTextArea,
  FieldRequiredHint,
  Stack,
} from '@/components';
import {
  DATE_INPUT_MAX_DATE,
  DATE_INPUT_MIN_DATE,
} from '@/constants/dateInput';
import { useDateInputFormatter } from '@/hooks';

/**
 * Budget form header fields.
 */
export function BudgetFormHeaderFields() {
  const dateInputFormatter = useDateInputFormatter();
  const { isNewMode } = useBudgetFormContext();
  const [budgetTypeField, , budgetTypeHelpers] = useField<BudgetType | null>(
    'budgetType',
  );

  // Budget type options. The legacy budgets without a type are displayed as mixed.
  const budgetTypeOptions = React.useMemo(
    () => [
      ...(budgetTypeField.value === null
        ? [{ label: intl.get('budget.type.mixed'), value: '' }]
        : []),
      ...Object.entries(BUDGET_TYPES).map(([type, { label }]) => ({
        label: intl.get(label),
        value: type,
      })),
    ],
    [budgetTypeField.value],
  );

  return (
    <Stack spacing={18} flex={1} className={styles.root}>
      {/* ----------- Name ----------- */}
      <FFormGroup
        name={'name'}
        label={intl.get('budget.form.name')}
        labelInfo={<FieldRequiredHint />}
        helperText={<ErrorMessage name={'name'} />}
        inline
      >
        <FInputGroup
          name={'name'}
          placeholder={intl.get('budget.form.name_placeholder')}
          fill={true}
          autoFocus={true}
        />
      </FFormGroup>

      {/* ----------- Description ----------- */}
      <FFormGroup
        name={'description'}
        label={intl.get('budget.form.description')}
        inline
      >
        <FTextArea
          name={'description'}
          placeholder={intl.get('budget.form.description_placeholder')}
          fill={true}
          rows={2}
        />
      </FFormGroup>

      {/* ----------- Budget type ----------- */}
      <FormGroup label={intl.get('budget.form.budget_type')} inline>
        <SegmentedControl
          inline
          size="small"
          aria-label={intl.get('budget.form.budget_type')}
          value={budgetTypeField.value ?? ''}
          onValueChange={(value) => {
            budgetTypeHelpers.setValue(value ? (value as BudgetType) : null);
          }}
          disabled={!isNewMode}
          options={budgetTypeOptions}
        />
      </FormGroup>

      {/* ----------- Start and end dates ----------- */}
      <div className={styles.dateRow}>
        <FFormGroup
          name={'fromDate'}
          label={intl.get('budget.form.start_date')}
          labelInfo={<FieldRequiredHint />}
          helperText={<ErrorMessage name={'fromDate'} />}
          inline
        >
          <FDateInput
            name={'fromDate'}
            {...dateInputFormatter}
            fill={true}
            minDate={DATE_INPUT_MIN_DATE}
            maxDate={DATE_INPUT_MAX_DATE}
            popoverProps={{ position: Position.BOTTOM_LEFT, minimal: true }}
            inputProps={{ leftIcon: <CalendarIcon /> }}
          />
        </FFormGroup>

        <FFormGroup
          name={'toDate'}
          label={intl.get('budget.form.end_date')}
          labelInfo={<FieldRequiredHint />}
          helperText={<ErrorMessage name={'toDate'} />}
          inline
        >
          <FDateInput
            name={'toDate'}
            {...dateInputFormatter}
            fill={true}
            minDate={DATE_INPUT_MIN_DATE}
            maxDate={DATE_INPUT_MAX_DATE}
            popoverProps={{ position: Position.BOTTOM_LEFT, minimal: true }}
            inputProps={{ leftIcon: <CalendarIcon /> }}
          />
        </FFormGroup>
      </div>
    </Stack>
  );
}
