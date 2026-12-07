import { round, sumBy, uniqueId } from 'lodash';
import intl from 'react-intl-universal';
import type {
  ManualJournalTemplate,
  ManualJournalTemplateBody,
} from '@bigcapital/sdk-ts';
import type { FormikErrors } from 'formik';
import { DATATYPES_LENGTH } from '@/constants/dataTypes';

export type JournalTemplateSide = 'debit' | 'credit';

export interface JournalTemplateLine {
  [key: string]: unknown;
  key: string;
  accountId: string | number;
  side: JournalTemplateSide | '';
  debit: string | number;
  credit: string | number;
  note: string;
}

export interface JournalTemplateFormValues {
  name: string;
  description: string;
  reference: string;
  basis: ManualJournalTemplate['basis'] | '';
  currencyCode: string;
  enterAmount: boolean;
  entries: JournalTemplateLine[];
}

export function createJournalTemplateLine(
  side?: JournalTemplateSide,
): JournalTemplateLine {
  return {
    key: uniqueId('journal-template-line-'),
    accountId: '',
    side: side ?? '',
    debit: '',
    credit: '',
    note: '',
  };
}

function templateEntries(
  template: ManualJournalTemplate,
): JournalTemplateLine[] {
  return [
    ...template.entries.map(({ accountId, side, amount, note }) => ({
      ...createJournalTemplateLine(side),
      accountId,
      debit: template.enterAmount && side === 'debit' ? (amount ?? '') : '',
      credit: template.enterAmount && side === 'credit' ? (amount ?? '') : '',
      note: note ?? '',
    })),
    createJournalTemplateLine(),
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
          createJournalTemplateLine('debit'),
          createJournalTemplateLine('credit'),
        ],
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

export function hasLineDetails(entry: JournalTemplateLine): boolean {
  return !!(entry.accountId || entry.debit || entry.credit || entry.note);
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
    const onePositiveAmount = (entry: JournalTemplateLine) => {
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
        note: entry.note || undefined,
      };
    }),
  };
}
