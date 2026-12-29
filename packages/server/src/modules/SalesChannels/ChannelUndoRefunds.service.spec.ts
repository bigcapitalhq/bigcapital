import { ConflictException } from '@nestjs/common';
import knex, { type Knex } from 'knex';
import { knexSnakeCaseMappers, type Model } from 'objection';
import { testConnector } from '../../../test/_utils/testConnector';
import { BaseQueryBuilder } from '@/models/Model';
import { AccountTransaction } from '../Accounts/models/AccountTransaction.model';
import { MatchedBankTransaction } from '../BankingMatching/models/MatchedBankTransaction';
import { RefundCreditNote } from '../CreditNoteRefunds/models/RefundCreditNote';
import { CreditNote } from '../CreditNotes/models/CreditNote';
import { CreditNoteAppliedInvoice } from '../CreditNotesApplyInvoice/models/CreditNoteAppliedInvoice';
import { ItemEntry } from '../TransactionItemEntry/models/ItemEntry';
import type { OrderSnapshot } from './ChannelOrderPreview';
import { creditHash } from './ChannelRefunds';
import { ChannelUndoRefundsService } from './ChannelUndoRefunds.service';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import { SalesChannelRefund } from './models/SalesChannelRefund';

const config = { client: 'mysql2', ...knexSnakeCaseMappers() };
const db = knex(config);
const trx = knex(config) as Knex.Transaction;

const { rules } = testConnector('test-store');

/** Isolate each command's tenant queries. */
afterEach(() => {
  jest.restoreAllMocks();
});

/** Release the connectionless tenant and transaction query builders. */
afterAll(async () => {
  await Promise.all([db.destroy(), trx.destroy()]);
});

/**
 * A manual return was recorded on the day after the store issued the credit.
 */
function setup() {
  const source = {
    id: 'gid://test/Refund/9007199254740993',
    date: '2026-10-02',
    paid: false,
    amount: 22,
    lines: [{ lineIndex: 0, amount: 20, tax: 2 }],
  };
  const order = {
    currency: 'USD',
    date: '2026-10-01',
    total: 110,
    refundTotal: 22,
    lines: [
      {
        kind: 'product',
        description: 'Shoes',
        quantity: 5,
        amount: 100,
        tax: 10,
      },
    ],
    refunds: [source],
  } as OrderSnapshot;
  const row = SalesChannelRecord.fromJson({ id: 31, channelId: 7 });
  const reference = 'Test 7 #93';
  const original = {
    customerId: 3,
    clearingAccountId: 10,
    entries: [{ sellAccountId: 20, taxRateId: 5 }],
    rates: new Map([[5, 10]]),
  };
  const claim = SalesChannelRefund.fromJson({
    id: 32,
    recordId: row.id,
    channelId: row.channelId,
    refundId: source.id,
    creditHash: creditHash(source),
    creditNoteId: 8,
    refundPaymentId: 9,
    paymentDate: '2026-10-03',
  });
  const credit = {
    id: 8,
    referenceNo: reference + ' refund #' + source.id,
    openedAt: source.date,
    creditNoteDate: source.date,
    customerId: 3,
    currencyCode: 'USD',
    amount: 22,
    refundedAmount: 22,
    invoicesAmount: 0,
    exchangeRate: 1,
  };
  const line = {
    referenceId: '8',
    index: 1,
    quantity: 1,
    rate: 20,
    description: 'Shoes',
    sellAccountId: 20,
    taxRateId: 5,
    taxRate: 10,
  };
  const payment = {
    id: 9,
    creditNoteId: credit.id,
    referenceNo: credit.referenceNo,
    date: claim.paymentDate,
    fromAccountId: 10,
    amount: 22,
    currencyCode: 'USD',
    exchangeRate: 1,
  };
  const rows: Record<string, unknown> = {
    [CreditNote.tableName]: [credit],
    [ItemEntry.tableName]: [line],
    [RefundCreditNote.tableName]: [payment],
    [SalesChannelRefund.tableName]: 1,
  };
  const queries: Knex.Sql[] = [];
  jest.spyOn(BaseQueryBuilder.prototype, 'execute').mockImplementation(
    /**
     * Compile actual Objection queries and emulate their locked results in this transaction.
     */
    async function (this: BaseQueryBuilder<Model>) {
      expect(this.modelClass().knex()).toBe(db);
      expect(this.knex()).toBe(trx);
      queries.push(this.toKnexQuery().toSQL());
      return rows[this.modelClass().tableName];
    },
  );
  const payments = { deleteCreditNoteRefund: jest.fn() };
  const credits = { deleteCreditNote: jest.fn() };
  const service = new ChannelUndoRefundsService(
    { verifyLedger: jest.fn() } as never,
    payments as never,
    credits as never,
    jest.fn().mockReturnValue(CreditNote.bindKnex(db)),
    jest.fn().mockReturnValue(ItemEntry.bindKnex(db)),
    jest.fn().mockReturnValue(RefundCreditNote.bindKnex(db)),
    jest.fn().mockReturnValue(CreditNoteAppliedInvoice.bindKnex(db)),
    jest.fn().mockReturnValue(MatchedBankTransaction.bindKnex(db)),
    jest.fn().mockReturnValue(AccountTransaction.bindKnex(db)),
    jest.fn().mockReturnValue(SalesChannelRefund.bindKnex(db)),
  );
  /**
   * Execute exactly the claims held by the parent order command.
   */
  function undo(claims = [claim]) {
    return service.undo(trx, row, order, reference, original, claims, rules);
  }
  return {
    claim,
    line,
    payment,
    credit,
    rows,
    payments,
    credits,
    queries,
    undo,
  };
}

/** A source return without a local claim never authorizes deleting a document by reference. */
it('ignores unposted store refunds', async () => {
  const { undo, queries } = setup();
  await undo([]);
  expect(queries).toEqual([]);
});

/** An open manual credit can be undone without creating or deleting a return of funds. */
it('removes only the linked credit when the manual return is pending', async () => {
  const { undo, claim, credit, rows, payments, credits } = setup();
  claim.refundPaymentId = null;
  claim.paymentDate = null;
  credit.refundedAmount = 0;
  rows[RefundCreditNote.tableName] = [];
  await undo();
  expect(payments.deleteCreditNoteRefund).not.toHaveBeenCalled();
  expect(credits.deleteCreditNote).toHaveBeenCalledWith(credit.id, trx);
});

/** A manually confirmed refund keeps its own return date and requires payment deletion first. */
it('reverses the confirmed return and credit before releasing its claim', async () => {
  const { undo, payments, credits, queries } = setup();
  await undo();
  expect(payments.deleteCreditNoteRefund).toHaveBeenCalledWith(9, trx);
  expect(credits.deleteCreditNote).toHaveBeenCalledWith(8, trx);
  expect(
    payments.deleteCreditNoteRefund.mock.invocationCallOrder[0],
  ).toBeLessThan(credits.deleteCreditNote.mock.invocationCallOrder[0]);
  expect(queries.pop()).toMatchObject({
    sql: expect.stringMatching(/delete from .*sales_channel_refunds/i),
    bindings: [7, 31, 8],
  });
  for (const { sql } of queries) expect(sql).toMatch(/for update$/i);
});

/** Validate the full allocation before any of the native deletion commands run. */
it.each([
  'channel',
  'source',
  'tax',
  'income',
  'credit',
  'date',
  'extra return',
  'application',
  'match',
])(
  'blocks a changed refund or dependency (%s)',
  /**
   * Alter one piece of the posting while keeping the source amount intact.
   */
  async (change) => {
    const { undo, claim, line, credit, payment, rows, payments, credits } =
      setup();
    if (change === 'channel') claim.channelId++;
    if (change === 'source') claim.creditHash = 'stale';
    if (change === 'tax') line.taxRateId++;
    if (change === 'income') line.sellAccountId++;
    if (change === 'credit') credit.customerId++;
    if (change === 'date') payment.date = '2026-10-02';
    if (change === 'extra return')
      rows[RefundCreditNote.tableName] = [payment, { ...payment, id: 17 }];
    if (change === 'application')
      rows[CreditNoteAppliedInvoice.tableName] = { id: 1 };
    if (change === 'match') rows[MatchedBankTransaction.tableName] = { id: 1 };
    await expect(undo()).rejects.toThrow(ConflictException);
    expect(payments.deleteCreditNoteRefund).not.toHaveBeenCalled();
    expect(credits.deleteCreditNote).not.toHaveBeenCalled();
  },
);

/** A missing ledger reversal must keep the durable import claim and abort the outer transaction. */
it('rejects incomplete cleanup before releasing the claim', async () => {
  const { undo, rows, queries } = setup();
  rows[AccountTransaction.tableName] = { id: 1 };
  await expect(undo()).rejects.toThrow(/ledger/);
  for (const { sql } of queries) expect(sql).not.toMatch(/delete from/i);
});
