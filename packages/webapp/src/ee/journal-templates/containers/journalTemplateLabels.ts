import intl from 'react-intl-universal';
import type { ManualJournalTemplate } from '@bigcapital/sdk-ts';

export const JOURNAL_TEMPLATE_REPORTING_LABELS = {
  general: 'journal_template.accrual_and_cash',
  accrual: 'journal_template.accrual',
  cash: 'journal_template.cash',
} as const;

export function getJournalTemplateTypeLabel(enterAmount: boolean) {
  return intl.get(
    enterAmount
      ? 'journal_template.based_on_amount'
      : 'journal_template.based_on_type',
  );
}

export function getJournalTemplateReportingLabel(
  basis: ManualJournalTemplate['basis'],
) {
  return intl.get(JOURNAL_TEMPLATE_REPORTING_LABELS[basis ?? 'general']);
}
