import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  HTMLSelect,
  InputGroup,
  Intent,
} from '@blueprintjs/core';
import { useFormikContext } from 'formik';
import { useId, useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import styles from './BudgetRowAutoFillDialog.module.scss';
import {
  getBudgetRowAutoFillEntries,
  getEntryFieldKey,
  MAX_BUDGET_ENTRY_AMOUNT,
} from './utils';
import type { BudgetFormValues, BudgetPeriod } from './types';
import type { BudgetRowIncrementMethod } from './utils';
import type { BudgetAccountTreeRow } from '@bigcapital/sdk-ts';
import type { FormEvent } from 'react';
import { useCurrentOrganizationBaseCurrency } from '@/hooks/query';

const EXAMPLE_STARTING_AMOUNT = '1000';
const EXAMPLE_INCREMENT = { percentage: '10', fixed: '100' };
const PREVIEW_PERIOD_COUNT = 3;

interface BudgetRowAutoFillDialogProps {
  row?: BudgetAccountTreeRow;
  periods: BudgetPeriod[];
  onClose: () => void;
}

export function BudgetRowAutoFillDialog({
  row,
  periods,
  onClose,
}: BudgetRowAutoFillDialogProps) {
  const startingAmountId = useId();

  return (
    <Dialog
      isOpen={!!row?.account}
      title={intl.get('budget.form.auto_fill.title', { account: row?.name })}
      onClose={onClose}
      onOpened={() => document.getElementById(startingAmountId)?.focus()}
    >
      {row?.account && (
        <BudgetRowAutoFillForm
          accountId={row.account.id}
          periods={periods}
          startingAmountId={startingAmountId}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

interface BudgetRowAutoFillFormProps {
  accountId: number;
  periods: BudgetPeriod[];
  startingAmountId: string;
  onClose: () => void;
}

function BudgetRowAutoFillForm({
  accountId,
  periods,
  startingAmountId,
  onClose,
}: BudgetRowAutoFillFormProps) {
  const { setValues } = useFormikContext<BudgetFormValues>();
  const [method, setMethod] = useState<BudgetRowIncrementMethod>('percentage');
  const [startingAmount, setStartingAmount] = useState('');
  const [increment, setIncrement] = useState('');
  const [hasInvalidAmounts, setHasInvalidAmounts] = useState(false);
  const methodId = useId();
  const incrementId = useId();
  const previewPeriods = periods.slice(0, PREVIEW_PERIOD_COUNT);
  const isExample = startingAmount === '' || increment === '';
  const previewEntries = getBudgetRowAutoFillEntries(
    accountId,
    previewPeriods,
    {
      startingAmount: Number(startingAmount || EXAMPLE_STARTING_AMOUNT),
      method,
      increment: Number(increment || EXAMPLE_INCREMENT[method]),
    },
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.stopPropagation();

    const rowEntries = getBudgetRowAutoFillEntries(accountId, periods, {
      startingAmount: Number(startingAmount),
      method,
      increment: Number(increment),
    });
    if (!rowEntries) {
      setHasInvalidAmounts(true);
      return;
    }

    setValues((values) => ({
      ...values,
      entries: { ...values.entries, ...rowEntries },
    }));
    onClose();
  };

  return (
    <form onSubmit={handleSubmit} onChange={() => setHasInvalidAmounts(false)}>
      <DialogBody>
        <FormGroup
          label={intl.get('budget.form.auto_fill.starting_amount')}
          labelFor={startingAmountId}
        >
          <InputGroup
            id={startingAmountId}
            type={'number'}
            min={0}
            step={'any'}
            placeholder={EXAMPLE_STARTING_AMOUNT}
            value={startingAmount}
            onChange={(event) => setStartingAmount(event.currentTarget.value)}
            required
          />
        </FormGroup>
        <div className={styles.incrementFields}>
          <FormGroup
            label={intl.get('budget.form.auto_fill.method')}
            labelFor={methodId}
          >
            <HTMLSelect
              id={methodId}
              value={method}
              onChange={(event) => {
                setMethod(
                  event.currentTarget.value === 'fixed'
                    ? 'fixed'
                    : 'percentage',
                );
                setIncrement('');
              }}
              fill
            >
              <option value={'percentage'}>
                {intl.get('budget.form.auto_fill.percentage')}
              </option>
              <option value={'fixed'}>
                {intl.get('budget.form.auto_fill.fixed')}
              </option>
            </HTMLSelect>
          </FormGroup>
          <FormGroup
            label={intl.get(
              method === 'percentage'
                ? 'budget.form.auto_fill.percentage_increment'
                : 'budget.form.auto_fill.fixed_increment',
            )}
            labelFor={incrementId}
            intent={hasInvalidAmounts ? Intent.DANGER : Intent.NONE}
          >
            <InputGroup
              id={incrementId}
              type={'number'}
              step={'any'}
              placeholder={EXAMPLE_INCREMENT[method]}
              value={increment}
              onChange={(event) => setIncrement(event.currentTarget.value)}
              required
            />
          </FormGroup>
        </div>
        {hasInvalidAmounts && (
          <p className={styles.validationMessage} role={'alert'}>
            {intl.get('budget.form.auto_fill.invalid_amounts', {
              max: MAX_BUDGET_ENTRY_AMOUNT.toLocaleString(),
            })}
          </p>
        )}
        <BudgetRowAutoFillPreview
          isExample={isExample}
          months={previewPeriods.map(({ key, label }) => ({
            key,
            label,
            amount: previewEntries?.[getEntryFieldKey(accountId, key)],
          }))}
        />
        <p className={styles.replaceHint}>
          {intl.get('budget.form.auto_fill.replace')}
        </p>
      </DialogBody>
      <DialogFooter
        actions={
          <>
            <Button
              type={'button'}
              onClick={onClose}
              text={intl.get('cancel')}
            />
            <Button
              type={'submit'}
              intent={Intent.PRIMARY}
              text={intl.get('budget.form.auto_fill.apply')}
            />
          </>
        }
      />
    </form>
  );
}

interface BudgetRowAutoFillPreviewProps {
  isExample: boolean;
  months: { key: string; label: string; amount?: string }[];
}

function BudgetRowAutoFillPreview({
  isExample,
  months,
}: BudgetRowAutoFillPreviewProps) {
  const currency = useCurrentOrganizationBaseCurrency();
  const { currentLocale } = intl.getInitOptions();
  const formatAmount = useMemo(
    () =>
      new Intl.NumberFormat(currentLocale, {
        style: currency ? 'currency' : 'decimal',
        currency,
        maximumFractionDigits: 3,
      }),
    [currency, currentLocale],
  );

  return (
    <div className={styles.preview}>
      <table className={styles.previewTable}>
        <caption>
          {intl.get(
            isExample
              ? 'budget.form.auto_fill.example'
              : 'budget.form.auto_fill.preview',
          )}
        </caption>
        <thead>
          <tr>
            {months.map(({ key, label }) => (
              <th key={key} scope={'col'}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {months.map(({ key, amount }) => (
              <td key={key}>
                {amount === undefined
                  ? '–'
                  : formatAmount.format(Number(amount))}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
