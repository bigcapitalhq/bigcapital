import type { Knex } from 'knex';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { events } from '@/common/events/events';
import { Features } from '@/common/types/Features';
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { BankCategorizationSuggestion } from '@/modules/BankingCategorize/models/BankCategorizationSuggestion';
import { BankCategoryClassifier } from '@/modules/BankingCategorize/suggestions/BankCategoryClassifier';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { MatchedBankTransaction } from '@/modules/BankingMatching/models/MatchedBankTransaction';
import { CashflowAction } from '@/modules/BankingTransactions/types/BankingTransactions.types';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import * as tenantAbilities from '@/modules/Roles/TenantAbilities';
import { Setting } from '@/modules/Settings/models/Setting';
import { authHeaders } from './_utils/gl';
import { createBankAccount, getTenantDb, post } from './_utils/reconciliation';
import { app } from './init-app-test';

const path = '/banking/categorization-suggestions';
const feature = {
  group: 'features',
  key: Features.BankCategorizationSuggestions,
};

/** Updates the feature through the same settings API as the preferences form. */
function enableSuggestions(value: boolean) {
  return request(app.getHttpServer())
    .put('/settings')
    .set(authHeaders())
    .send({ options: [{ ...feature, value }] })
    .expect(200);
}

/** Exercises tenant storage, eligibility and real posting with inference replaced locally. */
describe('Bank categorization suggestions', () => {
  let db: Knex;
  let accountId: number;
  let referenceNo: string;
  let classify: jest.SpyInstance;
  let original: Setting & { value: string };

  /** Imports one synthetic bank transaction and updates the corresponding counter. */
  async function feed(date = '2025-04-01', amount = -48) {
    const row = await UncategorizedBankTransaction.query(db).insertAndFetch({
      accountId,
      referenceNo,
      date,
      payee: amount < 0 ? 'Figma' : 'Savings interest',
      amount,
      currencyCode: 'USD',
    });
    await Account.query(db)
      .findById(accountId)
      .increment('uncategorizedTransactions', 1);
    return row;
  }

  /** Requests one suggestion over the public snake-case API. */
  function suggest(id: number) {
    return post(path, { uncategorized_transaction_id: id });
  }

  /** Saves reviewed values using the existing categorization route. */
  function save(
    row: UncategorizedBankTransaction,
    suggestionId?: number,
    creditAccountId = 1020,
  ) {
    return post('/banking/categorize', {
      uncategorized_transaction_ids: [row.id],
      date: row.date,
      transaction_type: row.amount > 0 ? 'other_income' : 'other_expense',
      credit_account_id: creditAccountId,
      branch_id: 1,
      reference_no: referenceNo,
      suggestion_id: suggestionId,
    });
  }

  /** Reverses a test posting through the public uncategorize operation. */
  function undo(id: number) {
    return request(app.getHttpServer())
      .delete('/banking/categorize/' + id)
      .set(authHeaders())
      .expect(200);
  }

  /** Uses a dedicated bank account and preserves the organization's previous feature setting. */
  beforeAll(async () => {
    db = await getTenantDb();
    accountId = await createBankAccount();
    original = await Setting.query(db)
      .findOne(feature)
      .castTo<Setting & { value: string }>();
  });

  /** Never send fixture data to an external provider, even on a configured development machine. */
  beforeEach(async () => {
    referenceNo = randomUUID();
    classify = jest
      .spyOn(app.get(BankCategoryClassifier), 'classify')
      .mockResolvedValue({ accountId: 1020, model: 'test-model' });
    await enableSuggestions(true);
  });

  /** Removes only this test's feed rows, bank matches, proposals and postings. */
  afterEach(async () => {
    classify.mockRestore();
    const rows = await UncategorizedBankTransaction.query(db)
      .where({ accountId })
      .withGraphFetched('matchedBankTransactions');
    for (const row of rows) {
      if (row.categorized) await undo(row.id);
      if (row.matchedBankTransactions.length) {
        await request(app.getHttpServer())
          .patch('/banking/matching/unmatch/' + row.id)
          .set(authHeaders())
          .expect(200);
      }
    }
    const removed = await UncategorizedBankTransaction.query(db)
      .where({ accountId })
      .delete();
    await Account.query(db)
      .findById(accountId)
      .decrement('uncategorizedTransactions', removed);
    await BankTransaction.query(db)
      .where({ cashflowAccountId: accountId })
      .delete();
  });

  /** Restores the preference and removes the temporary account. */
  afterAll(async () => {
    if (original)
      await enableSuggestions(['true', '1'].includes(String(original.value)));
    else await Setting.query(db).where(feature).delete();
    await request(app.getHttpServer())
      .delete('/accounts/' + accountId)
      .set(authHeaders())
      .expect(200);
  });

  /** Checks that the feature gate protects generation and approval independently. */
  it('requires opt-in, reuses a suggestion and suppresses it after dismissal', async () => {
    const row = await feed();
    await enableSuggestions(false);
    await suggest(row.id).expect(403);
    expect(classify).not.toHaveBeenCalled();
    await enableSuggestions(true);
    const { body } = await suggest(row.id).expect(200);
    expect(body).toMatchObject({
      status: 'suggested',
      source: 'ai',
      credit_account_id: 1020,
      transaction_type: 'other_expense',
    });
    await suggest(row.id).expect(200, body);
    await enableSuggestions(false);
    await save(row, body.suggestion_id).expect(409);
    await enableSuggestions(true);
    await post(path + '/' + body.suggestion_id + '/dismiss', {}).expect(204);
    await suggest(row.id).expect(200, { status: 'dismissed' });
    await save(row, body.suggestion_id).expect(409);
    expect(classify).toHaveBeenCalledTimes(1);
    expect(await BankTransaction.query(db).where({ referenceNo })).toHaveLength(
      0,
    );
    expect(
      await AccountTransaction.query(db).where({
        referenceNumber: referenceNo,
      }),
    ).toHaveLength(0);
    expect(await Account.query(db).findById(accountId)).toMatchObject({
      uncategorizedTransactions: 1,
    });
  });

  /** Check the server guard independently of the preference and visible UI controls. */
  it('requires both cashflow permissions to request, dismiss or post a suggestion', async () => {
    const row = await feed();
    const { body } = await suggest(row.id).expect(200);
    const cache = jest.spyOn(tenantAbilities, 'getCachedAbility');
    try {
      for (const ability of [CashflowAction.View, CashflowAction.Create]) {
        cache.mockReturnValue(
          tenantAbilities.getAbilityForRole({
            permissions: [
              { subject: AbilitySubject.Cashflow, ability, value: true },
            ],
          }),
        );
        await suggest(row.id).expect(403);
        await post(path + '/' + body.suggestion_id + '/dismiss', {}).expect(
          403,
        );
        await save(row, body.suggestion_id).expect(403);
      }
    } finally {
      cache.mockRestore();
    }
    expect(
      await BankCategorizationSuggestion.query(db).findById(body.suggestion_id),
    ).toMatchObject({ outcome: 'pending' });
  });

  /** A positive feed amount permits only an eligible income account. */
  it('rejects an expense choice for a deposit and saves a reviewed income account', async () => {
    const row = await feed('2025-04-01', 36);
    await suggest(row.id).expect(200, { status: 'unavailable' });
    const income = await Account.query(db)
      .findOne({ active: true, accountType: 'income' })
      .throwIfNotFound();
    classify.mockResolvedValueOnce({
      accountId: income.id,
      model: 'test-model',
    });
    const { body } = await suggest(row.id).expect(200);
    expect(body).toMatchObject({
      transaction_type: 'other_income',
      credit_account_id: income.id,
    });
    await save(row, body.suggestion_id, 1020).expect(409);
    await save(row, body.suggestion_id, income.id).expect(201);
    expect(
      await BankTransaction.query(db).where({ referenceNo }),
    ).toMatchObject([{ creditAccountId: income.id, amount: 36 }]);
  });

  /** A failure after claiming a suggestion must leave the review available for retry. */
  it('rolls back the review together with a failed posting', async () => {
    const row = await feed();
    const { body } = await suggest(row.id).expect(200);
    app.get(EventEmitter2).once(
      events.cashflow.onTransactionCategorizing,
      /** Simulate a conflicting claim inside the cashflow transaction. */
      ({ trx }: { trx: Knex.Transaction }) =>
        UncategorizedBankTransaction.query(trx)
          .findById(row.id)
          .patch({ categorized: true }),
    );
    await save(row, body.suggestion_id).expect(400);
    expect(
      await BankCategorizationSuggestion.query(db).findById(body.suggestion_id),
    ).toMatchObject({
      outcome: 'pending',
      finalAccountId: null,
      reviewedBy: null,
    });
    expect(await BankTransaction.query(db).where({ referenceNo })).toHaveLength(
      0,
    );
    await save(row, body.suggestion_id).expect(201);
  });

  /** Replays three real postings and verifies one successful review despite concurrent saves. */
  it('uses consistent history, posts once and stops using undone history', async () => {
    const january = await feed('2025-01-01');
    await save(january).expect(201);
    await save(await feed('2025-02-01')).expect(201);
    await save(await feed('2025-03-01')).expect(201);
    const row = await feed();
    const { body } = await suggest(row.id).expect(200);
    expect(body).toMatchObject({
      source: 'history',
      history_count: 3,
      credit_account_id: 1020,
    });
    expect(classify).not.toHaveBeenCalled();
    const results = await Promise.all([
      save(row, body.suggestion_id),
      save(row, body.suggestion_id),
    ]);
    expect(
      results
        .map(
          /** Compare status codes independently of request order. */
          (result) => result.status,
        )
        .sort(),
    ).toEqual([201, 409]);
    expect(
      await BankCategorizationSuggestion.query(db).findById(body.suggestion_id),
    ).toMatchObject({
      outcome: 'accepted',
      finalAccountId: 1020,
    });
    expect(await BankTransaction.query(db).where({ referenceNo })).toHaveLength(
      4,
    );
    await undo(row.id);
    await undo(january.id);
    const replacement = await suggest(row.id).expect(200);
    expect(replacement.body.source).toBe('ai');
    expect(replacement.body.suggestion_id).not.toBe(body.suggestion_id);
  });

  /** Rejects outdated evidence and records only the successfully saved correction. */
  it('invalidates stale proposals and allows an edited expense account', async () => {
    const row = await feed();
    const first = await suggest(row.id).expect(200);
    await UncategorizedBankTransaction.query(db)
      .findById(row.id)
      .patch({ payee: 'Adobe' });
    await save(row, first.body.suggestion_id).expect(409);
    const second = await suggest(row.id).expect(200);
    const edited = await Account.query(db)
      .where({ active: true, accountType: 'expense' })
      .whereNot('id', 1020)
      .first()
      .throwIfNotFound();
    await save(row, second.body.suggestion_id, edited.id).expect(201);
    expect(
      await BankCategorizationSuggestion.query(db).findById(
        second.body.suggestion_id,
      ),
    ).toMatchObject({
      outcome: 'edited',
      finalAccountId: edited.id,
    });
    expect(
      await BankTransaction.query(db).where({ referenceNo }),
    ).toMatchObject([{ creditAccountId: edited.id }]);
  });

  /** Reserves same-day duplicate candidates for matching, including outgoing cashflows. */
  it('routes a possible duplicate to matching and blocks stale approval', async () => {
    const row = await feed();
    const proposal = await suggest(row.id).expect(200);
    const date = new Date('2025-04-01');
    await BankTransaction.query(db).insert({
      cashflowAccountId: accountId,
      transactionType: 'OtherExpense',
      currencyCode: 'USD',
      amount: 48,
      date,
      publishedAt: date,
    });
    await suggest(row.id).expect(200, { status: 'review_match' });
    await save(row, proposal.body.suggestion_id).expect(409);
    expect(classify).toHaveBeenCalledTimes(1);
    expect(
      await BankCategorizationSuggestion.query(db).findById(
        proposal.body.suggestion_id,
      ),
    ).toMatchObject({ outcome: 'pending' });
  });

  /** A delayed provider response must not overwrite a newer transaction. */
  it('discards the prediction when the payee changes during inference', async () => {
    const row = await feed();
    /** Simulate another user correcting the imported text before the model replies. */
    classify.mockImplementationOnce(async () => {
      await UncategorizedBankTransaction.query(db)
        .findById(row.id)
        .patch({ payee: 'Different merchant' });
      return { accountId: 1020, model: 'test-model' };
    });
    await suggest(row.id).expect(200, { status: 'unavailable' });
    expect(
      await BankCategorizationSuggestion.query(db).where({ feedId: row.id }),
    ).toHaveLength(0);
  });

  /** Competing requests must not both claim the same bank transaction. */
  it('allows either a match or a reviewed posting exactly once', async () => {
    const row = await feed();
    const { body } = await suggest(row.id).expect(200);
    const date = new Date('2025-03-31');
    const manual = await BankTransaction.query(db).insert({
      cashflowAccountId: accountId,
      transactionType: 'OtherExpense',
      currencyCode: 'USD',
      amount: 48,
      date,
      publishedAt: date,
    });
    const [match, posting] = await Promise.all([
      post('/banking/matching/match', {
        uncategorizedTransactions: [row.id],
        matchedTransactions: [
          { referenceType: 'CashflowTransaction', referenceId: manual.id },
        ],
      }),
      save(row, body.suggestion_id),
    ]);
    const matched = match.status === 201;
    expect([match.status, posting.status]).toEqual(
      matched ? [201, 409] : [400, 201],
    );
    expect(
      await MatchedBankTransaction.query(db).where({
        uncategorizedTransactionId: row.id,
      }),
    ).toHaveLength(matched ? 1 : 0);
    expect(await BankTransaction.query(db).where({ referenceNo })).toHaveLength(
      matched ? 0 : 1,
    );
    expect(await Account.query(db).findById(accountId)).toMatchObject({
      uncategorizedTransactions: 0,
    });
    expect(
      await BankCategorizationSuggestion.query(db).findById(body.suggestion_id),
    ).toMatchObject({ outcome: matched ? 'pending' : 'accepted' });
  });
});
