import { round, sumBy } from 'lodash';
import intl from 'react-intl-universal';
import type {
  ManualJournalTemplate,
  ManualJournalTemplateBody,
} from '@bigcapital/sdk-ts';
import type { FormikErrors } from 'formik';
import { DATATYPES_LENGTH } from '@/constants/dataTypes';
import {
  defaultEntry,
  type MakeJournalEntry,
  type MakeJournalFormValues,
} from '@/containers/Accounting/MakeJournal/utils';

export interface JournalTemplateFormValues {
  name: string;
  description: string;
  reference: string;
  basis: MakeJournalFormValues['basis'];
  currencyCode: string;
  enterAmount: boolean;
  entries: MakeJournalEntry[];
}

function templateEntries(template: ManualJournalTemplate): MakeJournalEntry[] {
  return [
    ...template.entries.map(({ accountId, side, amount, note, taxRateId }) => ({
      ...defaultEntry,
      accountId,
      side,
      debit: template.enterAmount && side === 'debit' ? (amount ?? '') : '',
      credit: template.enterAmount && side === 'credit' ? (amount ?? '') : '',
      note: note ?? '',
      taxRateId: taxRateId ?? '',
    })),
    defaultEntry,
  ];
}

export function journalTemplateFormValues(
  baseCurrency: string,
  template?: ManualJournalTemplate,
): JournalTemplateFormValues {
  return {
    name: template?.name ?? '',
    description: template?.description ?? '',
    reference: template?.reference ?? '',
    basis: template?.basis ?? '',
    currencyCode: template?.currencyCode ?? baseCurrency,
    enterAmount: template?.enterAmount ?? false,
    entries: template
      ? templateEntries(template)
      : [
          { ...defaultEntry, side: 'debit' },
          { ...defaultEntry, side: 'credit' },
        ],
  };
}

export function applyJournalTemplate(
  journal: MakeJournalFormValues,
  template: ManualJournalTemplate,
  baseCurrency: string,
): MakeJournalFormValues {
  return {
    ...journal,
    templateId: template.id,
    description: template.description,
    reference: template.reference ?? '',
    basis: template.basis ?? '',
    currencyCode: template.currencyCode,
    exchangeRate:
      template.currencyCode === baseCurrency
        ? 1
        : template.currencyCode === journal.currencyCode
          ? journal.exchangeRate
          : '',
    entries: templateEntries(template),
  };
}

export function switchJournalTemplateMode(
  values: JournalTemplateFormValues,
  enterAmount: boolean,
): JournalTemplateFormValues {
  return {
    ...values,
    enterAmount,
    entries: enterAmount
      ? values.entries
      : values.entries.map((entry) => ({
          ...entry,
          side:
            Number(entry.debit) > 0
              ? 'debit'
              : Number(entry.credit) > 0
                ? 'credit'
                : entry.side,
          debit: '',
          credit: '',
        })),
  };
}

function hasLineDetails(entry: MakeJournalEntry): boolean {
  return !!(
    entry.accountId ||
    entry.debit ||
    entry.credit ||
    entry.taxRateId ||
    entry.note
  );
}

function validateTemplateLines(
  values: JournalTemplateFormValues,
): string | undefined {
  const lines = values.entries.filter(hasLineDetails);
  if (lines.some((entry) => !entry.accountId)) {
    return intl.get('journal_template.account_required');
  }
  if (lines.some((entry) => entry.note.length > DATATYPES_LENGTH.STRING)) {
    return intl.get('journal_template.text_too_long');
  }
  if (values.enterAmount) {
    const onePositiveAmount = (entry: MakeJournalEntry) => {
      const debit = Number(entry.debit);
      const credit = Number(entry.credit);
      return (debit > 0 && credit === 0) || (credit > 0 && debit === 0);
    };
    if (lines.some((entry) => !onePositiveAmount(entry))) {
      return intl.get('journal_template.amount_required');
    }
    const debit = round(
      sumBy(lines, (entry) => Number(entry.debit)),
      2,
    );
    const credit = round(
      sumBy(lines, (entry) => Number(entry.credit)),
      2,
    );
    if (debit <= 0 || credit <= 0 || debit !== credit) {
      return intl.get('should_total_of_credit_and_debit_be_equal');
    }
  } else if (
    lines.some((entry) => !entry.side) ||
    !lines.some((entry) => entry.side === 'debit') ||
    !lines.some((entry) => entry.side === 'credit')
  ) {
    return intl.get('journal_template.sides_required');
  }
}

export function validateJournalTemplate(
  values: JournalTemplateFormValues,
): FormikErrors<JournalTemplateFormValues> {
  const errors: FormikErrors<JournalTemplateFormValues> = {};
  const requiredFields = ['name', 'description'] as const;

  for (const field of requiredFields) {
    if (!values[field].trim()) {
      errors[field] = intl.get('journal_template.required');
    } else if (values[field].trim().length > DATATYPES_LENGTH.STRING) {
      errors[field] = intl.get('journal_template.text_too_long');
    }
  }
  if (values.reference.length > DATATYPES_LENGTH.STRING) {
    errors.reference = intl.get('journal_template.text_too_long');
  }
  const lineError = validateTemplateLines(values);
  if (lineError) {
    errors.entries = lineError;
  }
  return errors;
}

export function journalTemplateRequest(
  values: JournalTemplateFormValues,
): ManualJournalTemplateBody {
  const {
    entries,
    name,
    description,
    reference,
    basis,
    currencyCode,
    enterAmount,
  } = values;
  return {
    name: name.trim(),
    description: description.trim(),
    reference: reference.trim() || null,
    basis: basis || null,
    currencyCode: currencyCode || undefined,
    enterAmount,
    entries: entries.filter(hasLineDetails).map((entry) => {
      const side = enterAmount
        ? Number(entry.credit) > 0
          ? 'credit'
          : 'debit'
        : entry.side || 'debit';
      return {
        accountId: Number(entry.accountId),
        side,
        amount: enterAmount ? Number(entry[side]) : undefined,
        taxRateId: entry.taxRateId ? Number(entry.taxRateId) : undefined,
        note: entry.note || undefined,
      };
    }),
  };
}
