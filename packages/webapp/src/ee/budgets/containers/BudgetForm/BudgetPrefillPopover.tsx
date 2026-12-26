import {
  Button,
  FormGroup,
  HTMLSelect,
  Intent,
  Popover,
  PopoverInteractionKind,
  Position,
} from '@blueprintjs/core';
import { LightningIcon } from '@blueprintjs/icons/next';
import { useFormikContext } from 'formik';
import moment from 'moment';
import React from 'react';
import intl from 'react-intl-universal';
import styles from './BudgetForm.module.scss';
import { applyPrefillEntries } from './utils';
import type { BudgetFormValues, BudgetPeriod } from './types';
import type { BudgetAccount } from '@bigcapital/sdk-ts';
import { AppToaster, Group } from '@/components';
import { useBudgetPrefill } from '@/hooks/query';
import {
  useCurrentOrganizationAccountingBasis,
  type AccountingBasis,
} from '@/hooks/query/settings';

interface BudgetPrefillPopoverProps {
  periods: BudgetPeriod[];
  visibleAccounts: BudgetAccount[];
}

/**
 * Prefills budget entries with actual amounts from the selected source year.
 */
export function BudgetPrefillPopover({
  periods,
  visibleAccounts,
}: BudgetPrefillPopoverProps) {
  const { values, setValues, isSubmitting } =
    useFormikContext<BudgetFormValues>();
  const { budgetType, fromDate, toDate } = values;
  const organizationBasis = useCurrentOrganizationAccountingBasis();
  const { mutateAsync: prefillBudget, isPending } = useBudgetPrefill();
  const pendingRequest = React.useRef<symbol>();

  React.useLayoutEffect(
    () => () => {
      pendingRequest.current = undefined;
    },
    [budgetType, fromDate, toDate, visibleAccounts, isSubmitting],
  );

  const [isOpen, setIsOpen] = React.useState(false);
  const [selectedYear, setSelectedYear] = React.useState<number>();
  const [selectedBasis, setSelectedBasis] = React.useState<AccountingBasis>();
  const targetYear = moment(fromDate).year();
  const sourceYears = Array.from(
    { length: Math.min(7, Math.max(0, targetYear - 1900 + 1)) },
    (_, index) => targetYear - index,
  );
  const [budgetYear, previousYear] = sourceYears;
  const sourceYear =
    sourceYears.find((year) => year === selectedYear) ??
    previousYear ??
    budgetYear;
  const basis = selectedBasis ?? organizationBasis;
  const disabled =
    isSubmitting ||
    periods.length === 0 ||
    visibleAccounts.length === 0 ||
    sourceYear === undefined;

  const handleInteraction = (open: boolean) => {
    if (!open) {
      pendingRequest.current = undefined;
    }
    setIsOpen(open);
  };

  // Handles the prefill button click.
  const handlePrefill = async () => {
    if (
      disabled ||
      isPending ||
      pendingRequest.current ||
      !fromDate ||
      !toDate
    ) {
      return;
    }
    const request = Symbol();
    pendingRequest.current = request;
    try {
      const response = await prefillBudget({
        fromDate: moment(fromDate).format('YYYY-MM-DD'),
        toDate: moment(toDate).format('YYYY-MM-DD'),
        budgetType: budgetType ?? undefined,
        sourceYear,
        basis,
      });

      if (pendingRequest.current !== request) {
        return;
      }
      const accountIds = new Set(visibleAccounts.map(({ id }) => id));
      if (
        !response.entries.some(({ accountId }) => accountIds.has(accountId))
      ) {
        AppToaster.show({
          message: intl.get('budget.form.prefill.no_actuals', {
            year: sourceYear,
          }),
          intent: Intent.WARNING,
        });
        return;
      }
      await setValues((currentValues) => ({
        ...currentValues,
        entries: applyPrefillEntries(
          currentValues,
          response.entries,
          visibleAccounts,
          periods,
        ),
      }));
      if (pendingRequest.current !== request) {
        return;
      }
      setIsOpen(false);

      AppToaster.show({
        message: intl.get('budget.form.prefill.success', {
          year: sourceYear,
        }),
        intent: Intent.SUCCESS,
      });
    } catch (_error) {
      if (pendingRequest.current !== request) {
        return;
      }
      AppToaster.show({
        message: intl.get('budget.form.prefill.error'),
        intent: Intent.DANGER,
      });
    } finally {
      if (pendingRequest.current === request) {
        pendingRequest.current = undefined;
      }
    }
  };

  return (
    <Popover
      isOpen={isOpen && !disabled}
      onInteraction={handleInteraction}
      interactionKind={PopoverInteractionKind.CLICK}
      position={Position.TOP_RIGHT}
      content={
        <div className={styles.prefillPopover}>
          <FormGroup
            className={styles.prefillField}
            label={intl.get('budget.form.prefill.source_year')}
            labelFor={'budget-prefill-source-year'}
          >
            <HTMLSelect
              id={'budget-prefill-source-year'}
              value={sourceYear}
              onChange={(event) =>
                setSelectedYear(Number(event.currentTarget.value))
              }
              disabled={isPending}
              fill={true}
            >
              {sourceYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </HTMLSelect>
          </FormGroup>

          <FormGroup
            className={styles.prefillField}
            label={intl.get('budget.form.prefill.report_basis')}
            labelFor={'budget-prefill-report-basis'}
          >
            <HTMLSelect
              id={'budget-prefill-report-basis'}
              value={basis}
              onChange={(event) => {
                const value = event.currentTarget.value;
                if (value === 'cash' || value === 'accrual') {
                  setSelectedBasis(value);
                }
              }}
              disabled={isPending}
              fill={true}
              options={[
                { value: 'accrual', label: intl.get('accrual') },
                { value: 'cash', label: intl.get('cash') },
              ]}
            />
          </FormGroup>

          <Group position={'right'}>
            <Button
              text={intl.get('budget.form.prefill.action')}
              intent={Intent.PRIMARY}
              loading={isPending}
              onClick={handlePrefill}
              small
            />
          </Group>
        </div>
      }
    >
      <Button
        icon={<LightningIcon size={12} />}
        text={intl.get('budget.form.prefill.button')}
        disabled={disabled}
        variant={'minimal'}
      />
    </Popover>
  );
}
