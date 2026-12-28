import { groupBy, isEqual, sortBy } from 'lodash';
import * as moment from 'moment';
import { BankReconciliationTransaction } from '@/modules/BankingReconciliation/models/BankReconciliationTransaction';
import { reconciliationLockedError } from '@/modules/BankingReconciliation/reconciliationLockedError';
import {
  EditManualJournalDto,
  ManualJournalEntryDto,
} from '../dtos/ManualJournal.dto';
import { ManualJournal } from '../models/ManualJournal';
import { RetainedJournalEntry } from '../types/ManualJournals.types';
import { transformManualJournalEntry } from './transformManualJournalEntry';

/**
 * Normalizes optional values and assignment order before comparing a cleared line.
 */
function postingFields(entry: ManualJournalEntryDto) {
  return {
    credit: entry.credit ?? 0,
    debit: entry.debit ?? 0,
    note: entry.note ?? '',
    contactId: entry.contactId ?? null,
    branchId: entry.branchId ?? null,
    projectId: entry.projectId ?? null,
    trackingCategories: sortBy(
      transformManualJournalEntry(entry).trackingCategories,
      'categoryId',
    ),
  };
}

/**
 * Checks the journal fields copied to every posting, allowing omitted fields to retain their values.
 */
function changesPostingHeader(
  current: ManualJournal,
  edit: EditManualJournalDto,
) {
  return (
    !moment(current.date).isSame(edit.date, 'day') ||
    (edit.currencyCode !== undefined &&
      edit.currencyCode !== current.currencyCode) ||
    (edit.exchangeRate !== undefined &&
      edit.exchangeRate !== current.exchangeRate) ||
    (edit.basis !== undefined && edit.basis !== current.basis) ||
    (edit.journalNumber !== undefined &&
      edit.journalNumber !== current.journalNumber) ||
    (edit.reference !== undefined &&
      (edit.reference ?? '') !== (current.reference ?? ''))
  );
}

/**
 * Keeps each reconciled source and GL row together, rejecting changed, removed or ambiguous lines.
 */
export function retainReconciledJournalEntries(
  current: ManualJournal,
  edit: EditManualJournalDto,
  links: BankReconciliationTransaction[],
) {
  const retained: RetainedJournalEntry[] = [];
  const retainedIds = new Map<ManualJournalEntryDto, number>();
  if (links.length && changesPostingHeader(current, edit)) {
    throw reconciliationLockedError(links[0].reconciliationId);
  }

  /**
   * Uses the same line identity as the bank statement within this journal.
   */
  const lineKey = (entry: ManualJournalEntryDto) =>
    `${entry.accountId}:${entry.index}`;
  const previousLines = groupBy(current.entries, lineKey);
  const proposedLines = groupBy(edit.entries, lineKey);
  for (const link of links) {
    const key = `${link.accountId}:${link.transactionIndex}`;
    const previous = previousLines[key];
    const proposed = proposedLines[key];
    if (
      previous?.length !== 1 ||
      proposed?.length !== 1 ||
      !isEqual(postingFields(previous[0]), postingFields(proposed[0]))
    ) {
      throw reconciliationLockedError(link.reconciliationId);
    }

    const journalEntryId = previous[0].id;
    retainedIds.set(proposed[0], journalEntryId);
    retained.push({
      journalEntryId,
      accountTransactionId: link.accountTransactionId,
    });
  }

  /**
   * An ID-only upsert leaves the existing source and tracking assignments untouched.
   */
  const toGraphEntry = (entry: ManualJournalEntryDto) => {
    const id = retainedIds.get(entry);
    return id ? { id } : transformManualJournalEntry(entry);
  };
  return { entries: edit.entries.map(toGraphEntry), retained };
}
