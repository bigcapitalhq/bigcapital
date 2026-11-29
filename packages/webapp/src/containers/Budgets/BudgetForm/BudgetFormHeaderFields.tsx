import { Classes, FormGroup, HTMLSelect, Position } from '@blueprintjs/core';
import { ErrorMessage, useField } from 'formik';
import React from 'react';
import intl from 'react-intl-universal';
import { BUDGET_TYPES } from '../constants';
import { useBudgetFormContext } from './BudgetFormProvider';
import type { BudgetType } from '@bigcapital/sdk-ts';
import {
  Card,
  Col,
  FDateInput,
  FFormGroup,
  FInputGroup,
  FTextArea,
  Icon,
  Row,
} from '@/components';
import { useDateInputFormatter } from '@/hooks';

const DATE_INPUT_MIN_DATE = new Date(1900, 0, 1);
const DATE_INPUT_MAX_DATE = new Date(2200, 11, 31);

/**
 * Budget form header fields.
 */
export function BudgetFormHeaderFields() {
  const dateInputFormatter = useDateInputFormatter();
  const { isNewMode } = useBudgetFormContext();
  const [budgetTypeField] = useField<BudgetType | null>('budgetType');

  return (
    <Card className="budget-form__header-card">
      <h5 className={Classes.HEADING}>{intl.get('budget.form.details')}</h5>

      <Row>
        <Col xs={12} md={6}>
          <FFormGroup
            name={'name'}
            label={intl.get('budget.form.name')}
            labelInfo={intl.get('budget.form.name_required')}
            helperText={<ErrorMessage name={'name'} />}
          >
            <FInputGroup
              name={'name'}
              placeholder={intl.get('budget.form.name_placeholder')}
              fill={true}
              autoFocus={true}
            />
          </FFormGroup>
        </Col>

        <Col xs={12} md={6}>
          <FFormGroup
            name={'description'}
            label={intl.get('budget.form.description')}
          >
            <FTextArea
              name={'description'}
              placeholder={intl.get('budget.form.description_placeholder')}
              fill={true}
              rows={2}
            />
          </FFormGroup>
        </Col>
      </Row>

      <Row>
        <Col xs={12} md={6}>
          <FormGroup
            label={intl.get('budget.form.budget_type')}
            labelFor={'budget-type'}
          >
            <HTMLSelect
              id={'budget-type'}
              name={budgetTypeField.name}
              value={budgetTypeField.value ?? ''}
              onChange={budgetTypeField.onChange}
              onBlur={budgetTypeField.onBlur}
              disabled={!isNewMode}
              fill={true}
            >
              {budgetTypeField.value === null && (
                <option value="">{intl.get('budget.type.mixed')}</option>
              )}
              {Object.entries(BUDGET_TYPES).map(([type, { label }]) => (
                <option key={type} value={type}>
                  {intl.get(label)}
                </option>
              ))}
            </HTMLSelect>
          </FormGroup>
        </Col>
      </Row>

      <Row>
        <Col xs={12} md={6}>
          <FFormGroup
            name={'fromDate'}
            label={intl.get('budget.form.start_date')}
            helperText={<ErrorMessage name={'fromDate'} />}
          >
            <FDateInput
              name={'fromDate'}
              {...dateInputFormatter}
              fill={true}
              minDate={DATE_INPUT_MIN_DATE}
              maxDate={DATE_INPUT_MAX_DATE}
              popoverProps={{ position: Position.BOTTOM, minimal: true }}
              inputProps={{ leftIcon: <Icon icon={'date-range'} /> }}
            />
          </FFormGroup>
        </Col>

        <Col xs={12} md={6}>
          <FFormGroup
            name={'toDate'}
            label={intl.get('budget.form.end_date')}
            helperText={<ErrorMessage name={'toDate'} />}
          >
            <FDateInput
              name={'toDate'}
              {...dateInputFormatter}
              fill={true}
              minDate={DATE_INPUT_MIN_DATE}
              maxDate={DATE_INPUT_MAX_DATE}
              popoverProps={{ position: Position.BOTTOM, minimal: true }}
              inputProps={{ leftIcon: <Icon icon={'date-range'} /> }}
            />
          </FFormGroup>
        </Col>
      </Row>

      <p className={Classes.TEXT_MUTED + ' budget-form__hint'}>
        {intl.get('budget.form.period_hint')}
      </p>
    </Card>
  );
}
