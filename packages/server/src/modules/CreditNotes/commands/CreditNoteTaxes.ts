import { ConflictException } from '@nestjs/common';
import { bignumber } from 'mathjs';
import { AccountNormal } from '@/interfaces/Account';
import type { ILedgerEntry } from '@/modules/Ledger/types/Ledger.types';
import type { ItemEntry } from '@/modules/TransactionItemEntry/models/ItemEntry';
import type { CreditNote } from '../models/CreditNote';

/**
 * Rounds each tax-exclusive line to the precision of the native ledger.
 */
function creditLineTax(entry: ItemEntry) {
  return bignumber(entry.rate)
    .times(entry.quantity)
    .times(entry.taxRate)
    .div(100)
    .toDecimalPlaces(3);
}

/**
 * Stores the original percentages and includes the reversed tax in the available credit.
 */
export function applyCreditNoteTaxes(
  creditNote: CreditNote,
  taxRates: ReadonlyMap<number, number>,
) {
  let total = bignumber(creditNote.amount);
  for (const entry of creditNote.entries) {
    if (!entry.taxRateId) continue;
    const rate = taxRates.get(entry.taxRateId);
    if (!Number.isFinite(rate) || rate < 0) {
      throw new ConflictException('Check the original sale tax rate.');
    }
    entry.taxRate = rate;
    entry.isInclusiveTax = 0;
    total = total.plus(creditLineTax(entry));
  }
  creditNote.amount = total.toDecimalPlaces(3).toNumber();
}

/**
 * Reverses the same tax by rate on accrual and, when money is returned, on cash.
 */
export function creditNoteTaxEntries(
  creditNote: CreditNote,
  common: Omit<ILedgerEntry, 'index' | 'accountNormal'>,
  taxPayableAccountId: number,
  ratio = 1,
): ILedgerEntry[] {
  const entries: ILedgerEntry[] = [];
  for (const entry of creditNote.entries ?? []) {
    if (!entry.taxRateId || !entry.taxRate) continue;
    const tax = creditLineTax(entry);
    if (tax.isZero()) continue;
    if (!taxPayableAccountId)
      throw new ConflictException('Check the sales tax payable account.');
    entries.push({
      ...common,
      debit: tax.times(creditNote.exchangeRate).times(ratio).toNumber(),
      accountId: taxPayableAccountId,
      index: creditNote.entries.length + entries.length + 2,
      accountNormal: AccountNormal.CREDIT,
      taxRateId: entry.taxRateId,
      taxRate: entry.taxRate,
    });
  }
  return entries;
}
