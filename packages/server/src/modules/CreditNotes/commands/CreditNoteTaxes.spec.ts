import { AccountingBasis } from '@/common/types/AccountingBasis';
import { RefundCreditNoteCashGL } from '@/modules/CreditNoteRefunds/commands/RefundCreditNoteCashGL';
import { RefundCreditNote } from '@/modules/CreditNoteRefunds/models/RefundCreditNote';
import { ItemEntry } from '@/modules/TransactionItemEntry/models/ItemEntry';
import { CreditNote } from '../models/CreditNote';
import { CreditNoteAccrualGL } from './CreditNoteAccrualGL';
import { applyCreditNoteTaxes } from './CreditNoteTaxes';

/**
 * Recreates credit lines after the invoice discount has already been allocated.
 */
function line(rate: number, taxRateId?: number) {
  return Object.assign(new ItemEntry(), {
    quantity: 1,
    rate,
    discount: 0,
    sellAccountId: 500,
    taxRateId,
  });
}

/**
 * Builds a published, mixed-rate credit with no previous applications.
 */
function mixedCredit() {
  return Object.assign(new CreditNote(), {
    amount: 137.005,
    adjustment: 0,
    discount: 0,
    exchangeRate: 1,
    currencyCode: 'LYD',
    openedAt: new Date(),
    invoicesAmount: 0,
    refundedAmount: 0,
    entries: [line(100.005, 1), line(30, 2), line(7)],
  });
}

/**
 * Models the part of the credit actually returned to the customer.
 */
function refundLedger(creditNote: CreditNote, amount: number) {
  const refund = Object.assign(new RefundCreditNote(), {
    creditNote,
    amount,
    fromAccountId: 900,
    exchangeRate: 1,
  });
  return new RefundCreditNoteCashGL(refund)
    .setTaxPayableAccountId(600)
    .getLedger();
}

/**
 * Checks that the same gross amount and rate breakdown are reversed on each basis.
 */
function verifyMixedCredit() {
  const credit = mixedCredit();
  applyCreditNoteTaxes(
    credit,
    new Map([
      [1, 20],
      [2, 10],
    ]),
  );
  expect(credit.creditsRemaining).toBe(160.006);
  const accrual = new CreditNoteAccrualGL(credit)
    .setARAccountId(800)
    .setTaxPayableAccountId(600)
    .getCreditNoteLedger();
  const cash = refundLedger(credit, 160.006);
  expect(accrual.whereAccountId(800).getClosingCredit()).toBe(160.006);
  expect(cash.whereAccountId(900).getClosingCredit()).toBe(160.006);
  for (const [ledger, basis] of [
    [accrual, AccountingBasis.Accrual],
    [cash, AccountingBasis.Cash],
  ] as const) {
    expect(ledger.getClosingCredit()).toBeCloseTo(160.006, 6);
    expect(ledger.getClosingDebit()).toBeCloseTo(160.006, 6);
    expect(ledger.whereAccountId(500).getEntries()).toMatchObject([
      { basis, debit: 100.005, taxRateId: 1, taxRate: 20 },
      { basis, debit: 30, taxRateId: 2, taxRate: 10 },
      { basis, debit: 7 },
    ]);
    expect(ledger.whereAccountId(600).getEntries()).toMatchObject([
      { basis, debit: 20.001, taxRateId: 1, taxRate: 20 },
      { basis, debit: 3, taxRateId: 2, taxRate: 10 },
    ]);
  }
  credit.refundedAmount = 160.006;
  expect(credit.isClosed).toBe(true);
}

/**
 * Checks the tax and income only move in proportion to the cash actually returned.
 */
function verifyPartialCashReturn() {
  const credit = mixedCredit();
  credit.entries = [line(100, 1)];
  credit.amount = 100;
  applyCreditNoteTaxes(credit, new Map([[1, 20]]));
  const cash = refundLedger(credit, 30);
  expect(cash.whereAccountId(500).getClosingDebit()).toBe(25);
  expect(cash.whereAccountId(600).getClosingDebit()).toBe(5);
  expect(cash.getClosingCredit()).toBe(30);
  credit.refundedAmount = 30;
  expect(credit.creditsRemaining).toBe(90);
}

/**
 * Ensures tax cannot silently disappear if the original rate is missing.
 */
function verifyMissingRate() {
  /**
   * Uses an incomplete rate map for a two-rate credit.
   */
  function applyIncompleteMapping() {
    applyCreditNoteTaxes(mixedCredit(), new Map([[1, 20]]));
  }
  expect(applyIncompleteMapping).toThrow('Check the original sale tax rate.');
}

it(
  'reverses mixed sales tax and leaves the gross credit available',
  verifyMixedCredit,
);
it('scales cash tax reversals to partial payments', verifyPartialCashReturn);
it('refuses an incomplete tax mapping', verifyMissingRate);
