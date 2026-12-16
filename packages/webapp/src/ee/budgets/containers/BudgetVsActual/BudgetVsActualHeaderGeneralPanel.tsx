import { useFormikContext } from 'formik';
import React from 'react';
import intl from 'react-intl-universal';
import {
  type BudgetVsActualFormValues,
  getBudgetVsActualAccountFilterItems,
  getBudgetVsActualDateBounds,
} from './utils';
import type { Budget } from '@bigcapital/sdk-ts';
import {
  BPSelect,
  FCheckbox,
  FFormGroup,
  FSelect,
  Row,
  Col,
} from '@/components';
import { displayColumnsByOptions } from '@/containers/FinancialStatements/constants';
import { FinancialStatementDateFields } from '@/containers/FinancialStatements/FinancialStatementDateRange';
import { FinancialStatementsFilter } from '@/containers/FinancialStatements/FinancialStatementsFilter';
import { RadiosAccountingBasis } from '@/containers/FinancialStatements/RadiosAccountingBasis';

const displayColumnsByItems = displayColumnsByOptions.filter((option) =>
  ['month', 'quarter', 'year'].includes(option.by),
);

/**
 * Budget vs actual - Header - General panel.
 */
export function BudgetVsActualHeaderGeneralPanel({
  budgets,
}: {
  budgets: Budget[];
}) {
  const { values, setValues } = useFormikContext<BudgetVsActualFormValues>();
  const budgetId = Number(values.budgetId);
  const selectedBudget = budgets.find(({ id }) => id === budgetId);
  const dateBounds =
    selectedBudget && getBudgetVsActualDateBounds(selectedBudget);

  const handleBudgetChange = (budget: Budget) => {
    if (budget.id === budgetId) return;

    const { minDate, maxDate } = getBudgetVsActualDateBounds(budget);
    setValues({
      ...values,
      budgetId: budget.id,
      fromDate: minDate,
      toDate: maxDate,
    });
  };

  return (
    <div>
      <Row>
        <Col xs={4}>
          <FFormGroup
            name={'budgetId'}
            label={intl.get('budget_vs_actual.filter_budget')}
          >
            <BPSelect<Budget>
              items={budgets}
              selectedValue={budgetId}
              onItemChange={handleBudgetChange}
              valueAccessor={'id'}
              textAccessor={'name'}
              placeholder={intl.get('budget_vs_actual.select_budget')}
              buttonProps={{ fill: true }}
              filterable={true}
              popoverProps={{ minimal: true }}
            />
          </FFormGroup>
        </Col>
      </Row>

      <FinancialStatementDateFields
        dateBounds={dateBounds}
        disabled={!selectedBudget}
      />

      <Row>
        <Col xs={4}>
          <FFormGroup
            name={'displayColumnsType'}
            label={intl.get('display_report_columns')}
            inline={false}
            fastField
          >
            <FSelect
              name={'displayColumnsType'}
              items={displayColumnsByItems}
              valueAccessor={'key'}
              textAccessor={'name'}
              filterable={false}
              popoverProps={{ minimal: true }}
              fastField
            />
          </FFormGroup>
        </Col>
      </Row>

      <Row>
        <Col xs={12}>
          <FFormGroup
            name={'showDifference'}
            label={intl.get('budget_vs_actual.columns')}
            inline={false}
          >
            <div>
              <FCheckbox
                inline={true}
                label={intl.get('budget_vs_actual.difference')}
                name={'showDifference'}
              />
              <FCheckbox
                inline={true}
                label={intl.get('budget_vs_actual.difference_percentage')}
                name={'showDifferencePercentage'}
              />
            </div>
          </FFormGroup>
        </Col>
      </Row>

      <Row>
        <Col xs={4}>
          <FinancialStatementsFilter
            items={getBudgetVsActualAccountFilterItems()}
            buttonProps={{ fill: true }}
          />
        </Col>
      </Row>

      <RadiosAccountingBasis />
    </div>
  );
}
