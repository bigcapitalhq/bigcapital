import type { Knex } from 'knex';
import { ACCOUNT_TYPE } from '@/constants/accounts';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { BankCategoryCandidates } from './BankCategoryCandidates';

/** Builds a feed model with the same direction getters used by bank rule recognition. */
function feedRow(values: Record<string, unknown> = {}) {
  return Object.assign(new UncategorizedBankTransaction(), {
    date: '2026-07-01',
    amount: -10,
    accountId: 42,
    matchedBankTransactions: [],
    payee: 'Figma',
    description: '',
    ...values,
  });
}

/** Captures Objection calls while returning only the supplied fixture rows. */
function source(rows: object[] = []) {
  const builder = Object.assign(rows, {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    whereNot: jest.fn().mockReturnThis(),
    whereNotNull: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    modify: jest.fn().mockReturnThis(),
    withGraphFetched: jest.fn().mockReturnThis(),
    findByIds: jest.fn().mockReturnThis(),
    castTo: jest.fn().mockReturnThis(),
    count: jest.fn().mockReturnThis(),
    as: jest.fn().mockReturnThis(),
  });
  const query = jest.fn().mockReturnValue(builder);
  const relatedQuery = jest.fn().mockReturnValue(builder);
  const model = jest.fn().mockReturnValue({ query, relatedQuery });
  return { model, builder, query, relatedQuery };
}

/** Keeps each evaluation independent, including the workspace's chart of accounts. */
function fixture() {
  const rules = source();
  const accounts = source([{ id: 7, name: 'Subscriptions' }]);
  const prior = source();
  const postings = source();
  const matching = { hasPerfectMatch: jest.fn().mockResolvedValue(false) };
  const candidates = new BankCategoryCandidates(
    rules.model,
    accounts.model,
    prior.model,
    postings.model,
    matching as any,
  );
  return { candidates, matching, rules, accounts, prior, postings };
}

const software = {
  transactionType: 'OtherExpense',
  creditAccountId: 7,
  feedCount: 1,
};

/** Exercises deterministic checks before the model is asked to classify. */
describe('BankCategoryCandidates', () => {
  it.each([
    { pending: true },
    { excludedAt: '2026-06-01' },
    { categorized: true },
    { categorizeRefType: 'CashflowTransaction' },
    { categorizeRefId: 1 },
    { recognizedTransactionId: 3 },
    { matchedBankTransactions: [{}] },
    { matchedBankTransactions: undefined },
    { amount: 0 },
    { amount: NaN },
  ])(
    'rejects ineligible rows before querying the tenant: %j',
    /** A missing match relation must also fail closed. */
    async (values) => {
      const { candidates, rules } = fixture();
      expect(await candidates.evaluate(feedRow(values))).toEqual({
        status: 'unavailable',
      });
      expect(rules.query).not.toHaveBeenCalled();
    },
  );

  /** Uses the actual rule matcher for a global payee condition. */
  it('prioritizes rules while recognition is still queued', async () => {
    const { candidates, rules, matching } = fixture();
    rules.builder.push({
      applyIfAccountId: null,
      applyIfTransactionType: 'withdrawal',
      conditions: [{ field: 'payee', comparator: 'contains', value: 'figma' }],
    });
    expect(await candidates.evaluate(feedRow())).toEqual({
      status: 'unavailable',
    });
    expect(matching.hasPerfectMatch).not.toHaveBeenCalled();
  });

  /** A document payment is reviewable even without usable merchant text. */
  it('routes a possible duplicate to matching before the merchant check', async () => {
    const { candidates, matching, accounts } = fixture();
    matching.hasPerfectMatch.mockResolvedValue(true);
    expect(
      await candidates.evaluate(
        feedRow({ payee: '', description: 'Invoice payment' }),
      ),
    ).toEqual({ status: 'review_match' });
    expect(accounts.query).not.toHaveBeenCalled();
  });

  it.each([
    'Transfer to checking',
    'REFUND',
    'Chargeback',
    'Owner draw',
    'Stripe payout',
    'ATM withdrawal',
    'Credit card payment',
    'ACH 12345678',
    'POS #1234',
  ])(
    'abstains on ambiguous text: %s',
    /** No unsupported entry can fall back to a model prediction. */
    async (description) => {
      const { candidates } = fixture();
      expect(
        await candidates.evaluate(feedRow({ description, payee: '' })),
      ).toEqual({ status: 'unavailable' });
    },
  );

  /** Prevents a payee from hiding a reversal. */
  it('checks unsupported activity in a description even when the payee looks familiar', async () => {
    expect(
      await fixture().candidates.evaluate(
        feedRow({ description: 'Refund for order 83' }),
      ),
    ).toEqual({ status: 'unavailable' });
  });

  /** Checks both the normalized input and the allowed account types for a new deposit. */
  it('preserves the merchant label after removing links and variable references', async () => {
    const { candidates, accounts } = fixture();
    const result = await candidates.evaluate(
      feedRow({
        amount: 8,
        payee: '',
        description:
          'ACH Studio 54 ref:8278 me@private.test https://bank.test/abc',
      }),
    );
    expect(result).toMatchObject({
      status: 'eligible',
      transactionType: 'other_income',
      merchant: 'studio 54',
    });
    expect(result).not.toHaveProperty('history');
    expect(accounts.builder.whereIn).toHaveBeenCalledWith('accountType', [
      ACCOUNT_TYPE.INCOME,
      ACCOUNT_TYPE.OTHER_INCOME,
    ]);
    expect(accounts.builder.where).toHaveBeenCalledWith('active', true);
    expect(accounts.builder.whereNot).toHaveBeenCalledWith('id', 42);
    expect(accounts.builder.orderBy).toHaveBeenCalledWith('id');
  });

  /** Reveals each label only after its prediction, with no data from later dates. */
  it('records precision and coverage on a chronological synthetic holdout', async () => {
    const { candidates, prior, postings, accounts } = fixture();
    let correct = 0;
    let predicted = 0;
    const timeline = [7, 7, 7, 7, 7];
    for (const [index, accountId] of timeline.entries()) {
      const row = feedRow({
        date: '2026-01-0' + (index + 1),
        payee: '',
        description: 'POS FIGMA REF-' + (1200 + index),
      });
      const result = await candidates.evaluate(row);
      expect(result.status).toBe('eligible');
      if (result.status === 'eligible' && result.history) {
        predicted++;
        expect(result.history.count).toBe(index);
        if (
          result.history.accountId === accountId &&
          result.transactionType === 'other_expense'
        )
          correct++;
      }
      prior.builder.push({ ...row, categorizeRefId: index + 1 });
      postings.builder.push({ ...software, creditAccountId: accountId });
    }
    expect({
      precision: correct / predicted,
      coverage: predicted / timeline.length,
    }).toEqual({ precision: 1, coverage: 0.4 });
    expect(accounts.builder.whereIn).toHaveBeenCalledWith('accountType', [
      ACCOUNT_TYPE.EXPENSE,
      ACCOUNT_TYPE.OTHER_EXPENSE,
      ACCOUNT_TYPE.COST_OF_GOODS_SOLD,
    ]);
  });

  /** Verifies date, direction, account, group and transaction boundaries. */
  it('limits the history window and counts only single-row published cashflows', async () => {
    const { candidates, prior, postings, rules, accounts, matching } =
      fixture();
    const trx = {} as Knex.Transaction;
    prior.builder.push(
      { payee: 'Figma', categorizeRefId: 1 },
      { payee: 'Figma', categorizeRefId: 2 },
      { payee: 'Figma', categorizeRefId: 3 },
      { payee: 'Figma Design', categorizeRefId: 4 },
    );
    postings.builder.push(software, software, {
      ...software,
      feedCount: 2,
      creditAccountId: 8,
    });
    const row = feedRow();
    const result = await candidates.evaluate(row, trx);
    expect(result.status).toBe('eligible');
    expect(result).not.toHaveProperty('history');
    for (const src of [prior, postings, rules, accounts])
      expect(src.query).toHaveBeenCalledWith(trx);
    expect(matching.hasPerfectMatch).toHaveBeenCalledWith(row, trx);
    expect(prior.builder.where).toHaveBeenCalledWith({
      accountId: 42,
      categorized: true,
      categorizeRefType: 'CashflowTransaction',
    });
    expect(prior.builder.where).toHaveBeenCalledWith('date', '<', row.date);
    expect(prior.builder.where).toHaveBeenCalledWith('amount', '<', 0);
    expect(prior.builder.limit).toHaveBeenCalledWith(250);
    expect(postings.builder.findByIds).toHaveBeenCalledWith([1, 2, 3]);
    expect(postings.builder.modify).toHaveBeenCalledWith('published');
    expect(postings.builder.where).toHaveBeenCalledWith('date', '<', row.date);
    expect(postings.relatedQuery).toHaveBeenCalledWith(
      'categorizedBankTransactions',
      trx,
    );
  });

  it.each([
    [software, { ...software, creditAccountId: 8 }],
    [{ ...software, transactionType: 'TransferToAccount' }],
    [{ ...software, creditAccountId: 99 }],
  ])(
    'abstains on conflicting, unsupported or inactive prior decisions',
    /** A short history must not hide contradictory evidence. */
    async (...decisions) => {
      const { candidates, prior, postings } = fixture();
      for (const [index, decision] of decisions.entries()) {
        prior.builder.push({ payee: 'Figma', categorizeRefId: index + 1 });
        postings.builder.push(decision);
      }
      expect(await candidates.evaluate(feedRow())).toEqual({
        status: 'unavailable',
      });
    },
  );
});
