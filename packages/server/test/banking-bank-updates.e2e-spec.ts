import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import type { Knex } from 'knex';
import { omit } from 'lodash';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import type { Transaction as PlaidTransaction } from 'plaid';
import request = require('supertest');
import { Account } from '@/modules/Accounts/models/Account.model';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { PlaidSyncDb } from '@/modules/BankingPlaid/command/PlaidSyncDB';
import { BankReconciliation } from '@/modules/BankingReconciliation/models/BankReconciliation';
import { RecognizeUncategorizedTransactionsQueue } from '@/modules/BankingTranasctionsRegonize/_types';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { AuditLogService } from '@/modules/EE/AuditLogs/AuditLog.service';
import { TransactionsLockingRepository } from '@/modules/TransactionsLocking/TransactionsLockingRepository';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { authHeaders } from './_utils/gl';
import {
  createBankAccount,
  getTenantDb,
  post,
  reconcileEntry,
  undoReconciliation,
} from './_utils/reconciliation';
import { app, orgainzationId } from './init-app-test';

/** Exercises Plaid corrections against a real posting shared by two bank feed rows. */
describe('Categorized bank updates (e2e)', () => {
  const date = '2034-03-10';
  let db: Knex;
  let bank: Account;
  let transferAccount: Account;
  let plaidIds: string[];
  let postingId: number;
  let path: string;

  /** Reads the original feed identities, including excluded and categorized rows. */
  function feed() {
    return UncategorizedBankTransaction.query(db)
      .where({ accountId: bank.id })
      .orderBy('id');
  }

  /** Delivers Plaid withdrawals in source order, using null to remove a transaction. */
  async function sync(
    amounts: (number | null)[],
    currencyCode = bank.currencyCode,
  ) {
    const transactions: PlaidTransaction[] = [];
    const removed: string[] = [];
    for (const [index, amount] of amounts.entries()) {
      if (amount === null) {
        removed.push(plaidIds[index]);
      } else {
        transactions.push({
          account_id: bank.plaidAccountId,
          transaction_id: plaidIds[index],
          date,
          amount,
          name: `Withdrawal ${index + 1}`,
          iso_currency_code: currencyCode,
          pending: false,
        } as PlaidTransaction);
      }
    }

    const cls = app.get(ClsService);
    await cls.run(
      /** Resolve the same tenant models used by the background sync. */
      async () => {
        cls.set('organizationId', orgainzationId);
        await cls.resolveProxyProviders();
        const plaid = await app.resolve(PlaidSyncDb);
        await app.get(UnitOfWork).withTransaction(
          /** Commit the whole delivery before issuing review requests. */
          async (trx) => {
            if (removed.length)
              await plaid.syncRemoveTransactions(removed, trx);
            await plaid.syncAccountsTransactions(transactions, trx);
          },
        );
      },
    );
  }

  /** Reads the review and captures only the versions the user has actually seen. */
  async function review() {
    const { body } = await request(app.getHttpServer())
      .get(path)
      .set(authHeaders())
      .expect(200);
    const versions: string[] = [];
    for (const { update } of body.rows) {
      if (update && !update.resolved) versions.push(update.version);
    }
    const snapshot = { posting_id: body.posting_id, versions };
    return {
      body,
      keep: { ...snapshot, action: 'keep' },
      apply: {
        ...snapshot,
        action: 'apply',
        posting: omit(body.posting, 'credit_account_name'),
      },
    };
  }

  /** Verifies that the register and detail agree on the state of the whole group. */
  async function expectReviewFlags(pending: boolean, acknowledged: boolean) {
    const flags = {
      has_bank_update: pending,
      has_acknowledged_bank_update: acknowledged,
    };
    const register = await request(app.getHttpServer())
      .get('/banking/transactions')
      .query({ account_id: bank.id })
      .set(authHeaders())
      .expect(200);
    expect(register.body.transactions).toMatchObject([
      { reference_id: postingId, ...flags },
    ]);
    const detail = await request(app.getHttpServer())
      .get(`/banking/transactions/${postingId}`)
      .set(authHeaders())
      .expect(200);
    expect(detail.body).toMatchObject(flags);
    expect(detail.body).not.toHaveProperty('categorized_bank_transactions');
    expect(detail.body.uncategorized_transaction_id).toBe(
      register.body.transactions[0].uncategorized_transaction_id,
    );
  }

  /** Checks both sides of the journal and the account counter after a review. */
  async function expectPosting(amount: number) {
    const cashflows = await BankTransaction.query(db).where({
      cashflowAccountId: bank.id,
    });
    const entries = await AccountTransaction.query(db)
      .where({ referenceNumber: bank.plaidAccountId })
      .orderBy('index');
    expect(await Account.query(db).findById(bank.id)).toMatchObject({
      amount: amount ? -amount : 0,
      uncategorizedTransactions: 0,
    });
    if (!amount) {
      expect(cashflows).toHaveLength(0);
      expect(entries).toHaveLength(0);
      return;
    }
    expect(cashflows).toMatchObject([{ amount, isPublished: true }]);
    const referenceId = cashflows[0].id;
    expect(entries).toMatchObject([
      { accountId: bank.id, referenceId, credit: amount },
      { accountId: 1020, referenceId, debit: amount },
    ]);
    return referenceId;
  }

  /** Uses the seeded organization's tenant database for independent assertions. */
  beforeAll(async () => {
    db = await getTenantDb();
  });

  /** Imports two withdrawals and categorizes them as a single expense. */
  beforeEach(async () => {
    const queue = app.get<Queue>(
      getQueueToken(RecognizeUncategorizedTransactionsQueue),
    );
    jest.spyOn(queue, 'add').mockResolvedValue(undefined);
    bank = await Account.query(db).patchAndFetchById(
      await createBankAccount(),
      {
        plaidAccountId: randomUUID(),
      },
    );
    plaidIds = [randomUUID(), randomUUID()];
    await sync([50, 22]);
    const [first, second] = await feed();
    path = `/banking/categorize/${first.id}/bank-update`;
    await post('/banking/categorize', {
      uncategorizedTransactionIds: [first.id, second.id],
      date,
      transactionType: 'other_expense',
      creditAccountId: 1020,
      branchId: 1,
      referenceNo: bank.plaidAccountId,
    }).expect(201);
    postingId = await expectPosting(72);
  });

  /** Reverses the test posting before deleting its source rows and isolated accounts. */
  afterEach(async () => {
    jest.restoreAllMocks();
    if (!bank) return;
    const accountIds = transferAccount
      ? [bank.id, transferAccount.id]
      : [bank.id];
    await BankReconciliation.query(db)
      .whereIn('accountId', accountIds)
      .delete();
    const linked = await feed().where({ categorized: true }).first();
    if (linked) {
      await UncategorizedBankTransaction.query(db)
        .where({ accountId: bank.id })
        .patch({ pendingBankUpdate: null });
      await request(app.getHttpServer())
        .delete(`/banking/categorize/${linked.id}`)
        .set(authHeaders())
        .expect(200);
    }
    await UncategorizedBankTransaction.query(db)
      .where({ accountId: bank.id })
      .delete();
    for (const accountId of accountIds) {
      await request(app.getHttpServer())
        .delete(`/accounts/${accountId}`)
        .set(authHeaders())
        .expect(200);
    }
    bank = undefined;
    transferAccount = undefined;
  });

  /** Verifies replay safety before approval and after replacing the posting. */
  it('applies one correction to the whole group exactly once', async () => {
    const audit = jest.spyOn(app.get(AuditLogService), 'record');
    await sync([55]);
    const { body, apply } = await review();
    const creditAccount = await Account.query(db)
      .findById(1020)
      .throwIfNotFound();
    expect(body).toMatchObject({
      account_id: bank.id,
      account_name: bank.name,
      reconciliation_account_id: null,
      reconciliation_account_name: null,
      posting_id: postingId,
      posting: {
        credit_account_id: creditAccount.id,
        credit_account_name: creditAccount.name,
      },
      can_recategorize: true,
      rows: [
        {
          amount: -50,
          update: { amount: -55, removed: false, resolved: false },
        },
        { amount: -22, update: null },
      ],
    });
    const undo = await request(app.getHttpServer())
      .delete(`/banking/categorize/${body.rows[1].id}`)
      .set(authHeaders())
      .expect(400);
    expect(undo.body.errors[0].type).toBe('BANK_UPDATE_REVIEW_REQUIRED');
    await sync([55]);
    expect((await review()).apply.versions).toEqual(apply.versions);
    expect(await expectPosting(72)).toBe(postingId);

    await post(path, apply).expect(200);
    await sync([55]);
    const replacement = await expectPosting(77);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'bank_update_applied',
        subjectId: postingId,
        metadata: {
          replacementId: replacement,
          rows: [
            expect.objectContaining({
              amount: -50,
              update: expect.objectContaining({ amount: -55 }),
            }),
            expect.objectContaining({ amount: -22, update: null }),
          ],
        },
      }),
    );
    expect(await feed()).toMatchObject([
      { id: body.rows[0].id, amount: -55, categorizeRefId: replacement },
      { id: body.rows[1].id, amount: -22, categorizeRefId: replacement },
    ]);
  });

  /** Ensures an acknowledged bank amount stays acknowledged until the next correction. */
  it('keeps the original posting and rejects stale decisions', async () => {
    const audit = jest.spyOn(app.get(AuditLogService), 'record');
    await sync([50, 27]);
    const first = await review();
    await expectReviewFlags(true, false);
    await post(path, first.keep).expect(200);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'bank_update_kept',
        subjectId: postingId,
      }),
    );
    await sync([50, 27]);
    await expectReviewFlags(false, true);
    const [, kept] = await feed();
    expect(kept.amount).toBe(-22);
    expect(kept.bankUpdateResolvedAt).toBeTruthy();
    expect(kept.pendingBankUpdate.version).toBe(first.keep.versions[0]);

    await sync([50, 29]);
    const current = await review();
    await expectReviewFlags(true, false);
    expect(current.apply.versions).not.toEqual(first.apply.versions);
    await post(path, first.apply).expect(409);
    await post(path, first.keep).expect(409);
    expect((await review()).apply.versions).toEqual(current.apply.versions);
    expect(await expectPosting(72)).toBe(postingId);
  });

  /** Keep applies to one posting and does not suppress the bank values on a later undo. */
  it('preserves prior decisions across a replacement and restores the latest feed on undo', async () => {
    await sync([55]);
    await post(path, (await review()).keep).expect(200);
    await sync([55, 25]);
    await post(path, (await review()).apply).expect(200);
    await expectPosting(75);
    const [first] = await feed();
    expect(first.amount).toBe(-50);
    expect(first.bankUpdateResolvedAt).toBeTruthy();
    await request(app.getHttpServer())
      .delete(`/banking/categorize/${first.id}`)
      .set(authHeaders())
      .expect(200);
    expect(await feed()).toMatchObject([
      { amount: -55, pendingBankUpdate: null, bankUpdateResolvedAt: null },
      { amount: -25, pendingBankUpdate: null, bankUpdateResolvedAt: null },
    ]);
    expect(await Account.query(db).findById(bank.id)).toMatchObject({
      uncategorizedTransactions: 2,
    });
  });

  /** Never reverse a group when a decision omits a changed row or the revised total is zero. */
  it('requires all revisions and a nonzero total for a replacement', async () => {
    await sync([55, -55]);
    const { body, apply, keep } = await review();
    expect(body.can_recategorize).toBe(false);
    expect(apply.versions).toHaveLength(2);
    await post(path, { ...keep, versions: [keep.versions[0]] }).expect(409);
    await post(path, apply).expect(400);
    expect((await review()).apply.versions).toEqual(apply.versions);
    await post(path, keep).expect(200);
    await expectReviewFlags(false, true);
    expect(await expectPosting(72)).toBe(postingId);
  });

  /** An acknowledged removal must stay posted when another member of the group changes. */
  it('keeps a removed row when applying a different correction', async () => {
    await sync([null]);
    await post(path, (await review()).keep).expect(200);
    await sync([null, 25]);
    const { body, apply } = await review();
    expect(body.rows[0].update).toMatchObject({
      removed: true,
      resolved: true,
    });
    expect(apply.versions).toHaveLength(1);
    await post(path, apply).expect(200);
    const replacement = await expectPosting(75);
    const [kept, corrected] = await feed();
    expect(kept).toMatchObject({
      amount: -50,
      categorizeRefId: replacement,
      excludedAt: null,
      pendingBankUpdate: { removed: true },
    });
    expect(kept.bankUpdateResolvedAt).toBeTruthy();
    expect(corrected).toMatchObject({
      amount: -25,
      categorizeRefId: replacement,
      pendingBankUpdate: null,
    });
  });

  /** Forces a failure after reversal and checks the old posting and review survive. */
  it('rolls back every row when the replacement journal fails', async () => {
    await sync([55, 25]);
    const { apply } = await review();
    const saved = await feed();
    const insert = jest
      .spyOn(AccountTransaction.prototype, '$afterInsert')
      .mockRejectedValueOnce(new Error('Replacement journal failed'));
    await post(path, apply).expect(500);
    expect(insert).toHaveBeenCalled();
    expect(await feed()).toEqual(saved);
    expect(await expectPosting(72)).toBe(postingId);
    await post(path, apply).expect(200);
    await expectPosting(80);
  });

  /** Checks the lock at submission even when the bank revision has not changed. */
  it('protects the reconciliation until the user explicitly undoes it', async () => {
    await sync([55]);
    const { apply } = await review();
    const reconciliationId = await reconcileEntry(
      bank.id,
      date,
      -72,
      'CashflowTransaction',
      postingId,
      1,
    );
    expect((await review()).body).toMatchObject({
      reconciliation_id: reconciliationId,
      reconciliation_account_id: bank.id,
      reconciliation_account_name: bank.name,
      can_recategorize: false,
    });
    await post(path, apply).expect(400);
    expect(await expectPosting(72)).toBe(postingId);
    await undoReconciliation(reconciliationId);
    await post(path, apply).expect(200);
    await expectPosting(77);
  });

  /** A transfer can be reconciled on the receiving bank instead of the source bank. */
  it('names the receiving account when it owns the reconciliation', async () => {
    transferAccount = await Account.query(db)
      .findById(await createBankAccount())
      .throwIfNotFound();
    await sync([55]);
    const { apply } = await review();
    await post(path, {
      ...apply,
      posting: {
        ...apply.posting,
        transaction_type: 'transfer_to_account',
        credit_account_id: transferAccount.id,
      },
    }).expect(200);
    const [transfer] = await feed();
    const reconciliationId = await reconcileEntry(
      transferAccount.id,
      date,
      77,
      'CashflowTransaction',
      transfer.categorizeRefId,
      2,
    );
    await sync([60]);
    expect((await review()).body).toMatchObject({
      account_id: bank.id,
      account_name: bank.name,
      reconciliation_id: reconciliationId,
      reconciliation_account_id: transferAccount.id,
      reconciliation_account_name: transferAccount.name,
      posting: {
        credit_account_id: transferAccount.id,
        credit_account_name: transferAccount.name,
      },
    });
  });

  /** Simulate a period closing after the drawer opens without changing the shared tenant settings. */
  it('rejects a replacement when the posting period becomes locked', async () => {
    await sync([55]);
    const { apply, keep } = await review();
    jest
      .spyOn(app.get(TransactionsLockingRepository), 'getTransactionsLocking')
      .mockResolvedValue({
        isEnabled: true,
        isPartialUnlock: false,
        lockToDate: new Date('2034-03-31'),
        unlockFromDate: null,
        unlockToDate: null,
        lockReason: 'Closed month',
        unlockReason: '',
        partialUnlockReason: '',
      });
    expect((await review()).body).toMatchObject({
      is_locked: true,
      can_recategorize: false,
    });
    const response = await post(path, apply).expect(400);
    expect(response.body.errors[0].type).toBe('TRANSACTIONS_DATE_LOCKED');
    await post(path, keep).expect(200);
    expect(await expectPosting(72)).toBe(postingId);
  });

  /** Prevent one browser from replacing a posting a second browser has already resolved. */
  it('accepts only one concurrent decision for a revision', async () => {
    await sync([55]);
    const { apply } = await review();
    const [first, second] = await Promise.all([
      post(path, apply),
      post(path, apply),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    await expectPosting(77);
  });

  /** Prevents silently treating a different currency as the bank account currency. */
  it('allows only acknowledgement when the bank reports a currency change', async () => {
    const currency = bank.currencyCode === 'EUR' ? 'USD' : 'EUR';
    await sync([50], currency);
    const { body, apply, keep } = await review();
    expect(body.can_recategorize).toBe(false);
    expect(body.rows[0].update.currency_code).toBe(currency);
    await post(path, apply).expect(400);
    await post(path, keep).expect(200);
    expect(await expectPosting(72)).toBe(postingId);
    expect((await feed())[0].currencyCode).toBe(bank.currencyCode);
  });

  /** Do not infer a replacement currency when the bank retracts its old currency code. */
  it('blocks posting a correction with an unknown currency', async () => {
    await sync([55], null);
    const { body, apply } = await review();
    expect(body.can_recategorize).toBe(false);
    await post(path, apply).expect(400);
    expect(await expectPosting(72)).toBe(postingId);
  });

  /** A partial removal still needs a valid replacement for the remaining feed rows. */
  it('preserves the original posting when a partial removal has an invalid replacement', async () => {
    await sync([null]);
    const { apply } = await review();
    const invalidPostings = [
      undefined,
      { ...apply.posting, credit_account_id: bank.id },
      { ...apply.posting, exchange_rate: 0 },
    ];

    for (const posting of invalidPostings) {
      const response = await post(path, { ...apply, posting }).expect(400);
      expect(response.body.errors[0].type).toBe('INVALID_BANK_UPDATE_POSTING');
    }
    expect(await expectPosting(72)).toBe(postingId);
    expect((await review()).apply.versions).toEqual(apply.versions);
  });

  /** Retains removed source rows for history without counting them as available. */
  it('reposts the remaining withdrawal and reverses a fully removed posting', async () => {
    await sync([null]);
    const { body, apply } = await review();
    expect(body.rows[0].update.removed).toBe(true);
    await post(path, apply).expect(200);
    const replacement = await expectPosting(22);
    const [removed, remaining] = await feed();
    expect(removed.excludedAt).toBeTruthy();
    expect(removed.categorizeRefId).toBeNull();
    expect(remaining.categorizeRefId).toBe(replacement);

    path = `/banking/categorize/${remaining.id}/bank-update`;
    await sync([null, null]);
    const { versions } = (await review()).apply;
    await post(path, {
      action: 'apply',
      posting_id: replacement,
      versions,
    }).expect(200);
    await expectPosting(0);
    for (const row of await feed()) {
      expect(row.excludedAt).toBeTruthy();
      expect(row.categorizeRefId).toBeNull();
    }
  });
});
