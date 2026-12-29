import { Button, Intent } from '@blueprintjs/core';
import { Form, Formik, type FormikErrors } from 'formik';
import moment from 'moment';
import {
  formatAmount,
  formatAmountInput,
  normalizeAmountInput,
  t,
} from './statement';
import styles from './Statement.module.scss';
import type {
  BankStatementDraftRowDto,
  BankStatementRowEditDto,
} from '@bigcapital/sdk-ts';
import type { ReactNode } from 'react';
import { FFormGroup, FInputGroup } from '@/components/Forms';

interface RowFormProps {
  active: BankStatementDraftRowDto | 'new' | null;
  onSave: (edit: BankStatementRowEditDto) => void;
  children: ReactNode;
}

interface EditorProps {
  row?: BankStatementDraftRowDto;
  saving: boolean;
  onCancel: () => void;
}

/** Translate the signed feed amount into two positive statement columns. */
function editorValues(row: BankStatementDraftRowDto | null, adding: boolean) {
  const amount = row?.amount ?? 0;
  return {
    editing: adding ? 'new' : row?.id,
    date: row?.date ?? '',
    description: row?.description ?? '',
    referenceNo: row?.referenceNo ?? '',
    deposit: amount > 0 ? formatAmountInput(amount) : '',
    withdrawal: amount < 0 ? formatAmountInput(-amount) : '',
    balance: row?.balance != null ? formatAmountInput(row.balance) : '',
  };
}

type EditorValues = ReturnType<typeof editorValues>;

/** Show the original cell strings, including signs or ambiguous dates that need correction. */
function ScannedValues({ row }: { row: BankStatementDraftRowDto }) {
  const cells = Object.entries(row.rawData).filter(
    /** Omit empty OCR cells and keep the original zeroes. */
    ([, value]) => value != null && value !== '',
  );
  if (!cells.length) return null;
  return (
    <div className={styles.source}>
      <strong>{t('source')}</strong>
      {row.pageNumber && <span>{t('page', { number: row.pageNumber })}</span>}
      {row.confidence != null && (
        <span>{t('confidence', { percent: row.confidence })}</span>
      )}
      {cells.map(
        /** Keep every original value paired with its own source column. */
        ([key, value]) => (
          <span key={key}>
            {t(key === 'referenceNo' ? 'reference' : key)} <bdi>{value}</bdi>
          </span>
        ),
      )}
    </div>
  );
}

/** Keep the active correction in Formik even when its virtual row scrolls out of view. */
export function StatementRowForm({ active, onSave, children }: RowFormProps) {
  const row = active === 'new' ? null : active;
  /** Validate the calendar date and feed precision before converting amounts to numbers. */
  function validate(values: EditorValues) {
    const errors: FormikErrors<EditorValues> = {};
    if (
      !/^[1-9]\d{3}-\d\d-\d\d$/.test(values.date) ||
      !moment(values.date, 'YYYY-MM-DD', true).isValid()
    )
      errors.date = t('invalid_date');
    if ([...values.referenceNo].length > 255)
      errors.referenceNo = t('long_reference');
    if (!!values.deposit === !!values.withdrawal)
      errors.deposit = t('one_amount');
    for (const field of ['deposit', 'withdrawal'] as const) {
      const value = normalizeAmountInput(values[field]);
      if (value && !/^\d{1,10}(?:\.\d{1,3})?$/.test(value))
        errors[field] = t('invalid_money');
      else if (value && Number(value) === 0) errors[field] = t('one_amount');
    }
    if (!values.balance && row?.balance != null)
      errors.balance = t('required_balance');
    const balance = normalizeAmountInput(values.balance);
    if (balance && !/^-?\d{1,10}(?:\.\d{1,3})?$/.test(balance))
      errors.balance = t('invalid_money');
    return errors;
  }

  /** Submit an explicit signed amount without sending OCR evidence or computed flags. */
  function save(values: EditorValues) {
    onSave({
      id: row?.id,
      date: values.date,
      description: values.description,
      referenceNo: values.referenceNo,
      amount: values.deposit
        ? Number(normalizeAmountInput(values.deposit))
        : -Number(normalizeAmountInput(values.withdrawal)),
      balance: values.balance
        ? Number(normalizeAmountInput(values.balance))
        : undefined,
    });
  }
  return (
    <Formik
      initialValues={editorValues(row, active === 'new')}
      enableReinitialize
      validate={validate}
      onSubmit={save}
    >
      <>{children}</>
    </Formik>
  );
}

/** Edit a single transaction and submit it atomically against the displayed draft. */
export function StatementRowEditor({ row, saving, onCancel }: EditorProps) {
  return (
    <Form noValidate className={styles.editor}>
      {row && <ScannedValues row={row} />}
      <div className={styles.fields}>
        <FFormGroup name="date" labelFor="statement-date" label={t('date')}>
          <FInputGroup
            name="date"
            type="date"
            id="statement-date"
            disabled={saving}
            autoFocus
          />
        </FFormGroup>
        <FFormGroup
          name="description"
          labelFor="statement-description"
          label={t('description')}
        >
          <FInputGroup
            name="description"
            id="statement-description"
            disabled={saving}
            maxLength={16000}
          />
        </FFormGroup>
        <FFormGroup
          name="referenceNo"
          labelFor="statement-reference"
          label={t('reference')}
        >
          <FInputGroup
            name="referenceNo"
            id="statement-reference"
            disabled={saving}
            maxLength={255}
          />
        </FFormGroup>
        {(['deposit', 'withdrawal', 'balance'] as const).map(
          /** Use text fields to preserve precision and prevent automatic browser rounding. */
          (name) => (
            <FFormGroup
              key={name}
              name={name}
              labelFor={'statement-' + name}
              label={t(name)}
            >
              <FInputGroup
                name={name}
                id={'statement-' + name}
                inputMode="decimal"
                dir="ltr"
                disabled={saving}
                placeholder={formatAmount(0)}
              />
            </FFormGroup>
          ),
        )}
      </div>
      <div className={styles.buttons}>
        <Button type="button" disabled={saving} onClick={onCancel}>
          {t('cancel')}
        </Button>
        <Button type="submit" intent={Intent.PRIMARY} loading={saving}>
          {t('save')}
        </Button>
      </div>
    </Form>
  );
}
