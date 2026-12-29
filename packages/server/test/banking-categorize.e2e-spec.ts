import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { events } from '@/common/events/events';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
import { LedgerClickHouseSink } from '@/modules/Analytics/services/LedgerClickHouseSink.service';
import { BankReconciliation } from '@/modules/BankingReconciliation/models/BankReconciliation';
import { BankReconciliationTransaction } from '@/modules/BankingReconciliation/models/BankReconciliationTransaction';
import { BankReconciliationStatus } from '@/modules/BankingReconciliation/types/BankingReconciliation.types';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { authHeaders } from './_utils/gl';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Banking Categorize (e2e)', () => {
  it('/banking/categorize (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/banking/categorize')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        uncategorizedTransactionIds: [1],
        accountId: 1000,
        categoryId: 1,
      });

    // Categorization only succeeds when bank data was synced into the organization.
    expect([200, 400, 404]).toContain(response.status);
  });

  it('/banking/categorize/:id (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .delete('/banking/categorize/1')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader);

    expect([200, 404]).toContain(response.status);
  });

  it('/banking/categorize/bulk (DELETE)', async () => {
    const response = await request(app.getHttpServer())
      .delete('/banking/categorize/bulk')
      .query({ uncategorizedTransactionIds: [1, 2] })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader);

    expect([200, 404]).toContain(response.status);
  });

  describe('withdrawal categorization', () => {
    let db: Knex;
    let withdrawal: UncategorizedBankTransaction;
    let referenceNo: string;

    /**
     * Seeds a withdrawal and counts it as an imported bank feed row.
     */
    const createWithdrawal = async (amount: number) => {
      const row = await UncategorizedBankTransaction.query(db).insertAndFetch({
        date: '2024-01-01',
        amount,
        currencyCode: 'USD',
        accountId: 1000,
        referenceNo,
      });
      await db('accounts')
        .where({ id: row.accountId })
        .increment('uncategorizedTransactions', 1);
      return row;
    };

    /**
     * Reads the bank balance and feed counter independently of the API.
     */
    const getBankState = async () => {
      const account = await db('accounts')
        .where({ id: withdrawal.accountId })
        .first('amount', 'uncategorizedTransactions');
      return {
        balance: Number(account.amount),
        count: account.uncategorizedTransactions,
      };
    };

    /**
     * Reloads a feed row to check its committed categorization.
     */
    const getFeedRow = (id = withdrawal.id) =>
      UncategorizedBankTransaction.query(db).findById(id);

    /**
     * Finds all cashflows for the request, including any orphaned postings.
     */
    const getCashflows = () => BankTransaction.query(db).where({ referenceNo });

    /**
     * Finds every ledger entry created with the test reference.
     */
    const getEntries = () =>
      AccountTransaction.query(db).where({ referenceNumber: referenceNo });

    /**
     * Undoes one categorization using a source feed ID.
     */
    const uncategorize = (feedId: number) =>
      request(app.getHttpServer())
        .delete(`/banking/categorize/${feedId}`)
        .set(authHeaders());

    /**
     * Marks the bank entry as reconciled until the test removes the reconciliation.
     */
    const reconcile = async (referenceId: number) => {
      const bankEntry = await getEntries()
        .findOne({ accountId: withdrawal.accountId, referenceId })
        .throwIfNotFound();
      const reconciliation = await BankReconciliation.query(db).insert({
        accountId: withdrawal.accountId,
        startDate: withdrawal.date,
        endDate: withdrawal.date,
        status: BankReconciliationStatus.Reconciled,
      });
      await BankReconciliationTransaction.query(db).insert({
        reconciliationId: reconciliation.id,
        accountId: bankEntry.accountId,
        accountTransactionId: bankEntry.id,
        referenceType: bankEntry.referenceType,
        referenceId: bankEntry.referenceId,
        transactionIndex: bankEntry.index,
      });
      return reconciliation;
    };

    beforeAll(async () => {
      const cls = app.get(ClsService);
      const tenantKnex = app.get<() => Knex>(TENANCY_DB_CONNECTION);
      db = await cls.run(async () => {
        cls.set('organizationId', orgainzationId);
        await cls.resolveProxyProviders([TENANCY_DB_CONNECTION]);
        return tenantKnex();
      });
    });

    beforeEach(async () => {
      referenceNo = randomUUID();
      withdrawal = await createWithdrawal(-72);
    });

    afterEach(async () => {
      const groups = await UncategorizedBankTransaction.query(db)
        .where({ referenceNo, categorized: true })
        .groupBy('categorizeRefId')
        .min('id as id');
      for (const group of groups) {
        await uncategorize(group.id).expect(200);
      }
      const removed = await UncategorizedBankTransaction.query(db)
        .where({ referenceNo })
        .delete();
      await db('accounts')
        .where({ id: withdrawal.accountId })
        .decrement('uncategorizedTransactions', removed);
    });

    /**
     * Submits the selected withdrawals as a single expense.
     */
    const categorize = (ids: number[]) =>
      request(app.getHttpServer())
        .post('/banking/categorize')
        .set(authHeaders())
        .send({
          uncategorizedTransactionIds: ids,
          date: withdrawal.date,
          transactionType: 'other_expense',
          creditAccountId: 1020,
          branchId: 1,
          referenceNo,
        });

    /**
     * Verifies that competing requests produce one cashflow and one bank credit.
     */
    const expectSinglePosting = async (ids: number[], amount: number) => {
      const responses = await Promise.all([
        categorize(ids),
        categorize([...ids].reverse()),
      ]);
      expect(responses.map((res) => res.status).sort()).toEqual([201, 400]);
      expect(
        responses.find((res) => res.status === 400).body.errors[0].type,
      ).toBe('TRANSACTION_ALREADY_CATEGORIZED');

      const feed = await getFeedRow();
      expect(feed.categorized).toBeTruthy();
      expect(feed.categorizeRefType).toBe('CashflowTransaction');
      expect(await getCashflows()).toMatchObject([
        { id: feed.categorizeRefId, amount, isPublished: true },
      ]);
      const credits = await getEntries().where(
        'accountId',
        withdrawal.accountId,
      );
      expect(credits).toMatchObject([
        { referenceId: feed.categorizeRefId, credit: amount },
      ]);
      return feed.categorizeRefId;
    };

    it('posts one cashflow and one bank credit for two concurrent requests', async () => {
      await expectSinglePosting([withdrawal.id], 72);
    });

    it('claims each row once when concurrent batches arrive in opposite orders', async () => {
      const other = await createWithdrawal(-28);
      const cashflowId = await expectSinglePosting(
        [withdrawal.id, other.id],
        100,
      );
      expect((await getFeedRow(other.id)).categorizeRefId).toBe(cashflowId);
    });

    it.each([1, 2])(
      'blocks direct deletion and restores the feed on uncategorize (group size %i)',
      /**
       * Exercises both a single withdrawal and a group submitted in reverse order.
       */
      async (size) => {
        const ids = [withdrawal.id];
        if (size === 2) ids.unshift((await createWithdrawal(-28)).id);
        const before = await getBankState();
        await categorize(ids).expect(201);
        const cashflowId = (await getFeedRow()).categorizeRefId;
        const path = `/banking/transactions/${cashflowId}`;
        const detail = await request(app.getHttpServer())
          .get(path)
          .set(authHeaders())
          .expect(200);
        expect(detail.body).toMatchObject({
          status: 'categorized',
          is_reconciled: false,
          uncategorized_transaction_id: withdrawal.id,
        });

        const deletion = await request(app.getHttpServer())
          .delete(path)
          .set(authHeaders())
          .expect(400);
        expect(deletion.body.errors[0].type).toBe(
          'CANNOT_DELETE_TRANSACTION_CONVERTED_FROM_UNCATEGORIZED',
        );
        expect(await getCashflows()).toMatchObject([{ id: cashflowId }]);
        expect(await getEntries()).toHaveLength(2);
        expect((await getBankState()).count).toBe(before.count - size);
        for (const id of ids) {
          expect((await getFeedRow(id)).categorizeRefId).toBe(cashflowId);
        }

        await uncategorize(ids[0]).expect(200);
        for (const id of ids) {
          const feed = await getFeedRow(id);
          expect(feed.categorized).toBeFalsy();
          expect(feed.categorizeRefType).toBeNull();
          expect(feed.categorizeRefId).toBeNull();
        }
        expect(await getCashflows()).toHaveLength(0);
        expect(await getEntries()).toHaveLength(0);
        expect(await getBankState()).toEqual(before);
      },
    );

    it('restores a group only once when two requests undo different rows', async () => {
      const other = await createWithdrawal(-28);
      const before = await getBankState();
      await categorize([withdrawal.id, other.id]).expect(201);

      const results = await Promise.all([
        uncategorize(withdrawal.id),
        uncategorize(other.id),
      ]);
      expect(results.map((result) => result.status).sort()).toEqual([200, 400]);
      expect(await getCashflows()).toHaveLength(0);
      expect(await getEntries()).toHaveLength(0);
      expect(await getBankState()).toEqual(before);
    });

    it('reverses a posting once when a bulk request includes both source rows', async () => {
      const other = await createWithdrawal(-28);
      const ids = [other.id, withdrawal.id];
      const before = await getBankState();
      await categorize(ids).expect(201);

      await request(app.getHttpServer())
        .delete('/banking/categorize/bulk')
        .query({ uncategorizedTransactionIds: ids })
        .set(authHeaders())
        .expect(200);
      expect(await getCashflows()).toHaveLength(0);
      expect(await getEntries()).toHaveLength(0);
      expect(await getBankState()).toEqual(before);
    });

    it('rolls back single and bulk uncategorization if a bank entry is reconciled', async () => {
      const locked = await createWithdrawal(-28);
      await categorize([withdrawal.id]).expect(201);
      await categorize([locked.id]).expect(201);
      const firstCashflowId = (await getFeedRow()).categorizeRefId;
      const lockedCashflowId = (await getFeedRow(locked.id)).categorizeRefId;
      const posted = await getBankState();
      const reconciliation = await reconcile(lockedCashflowId);
      const deletionSync = jest.spyOn(
        app.get(LedgerClickHouseSink),
        'onLedgerDeleted',
      );
      try {
        const detail = await request(app.getHttpServer())
          .get(`/banking/transactions/${lockedCashflowId}`)
          .set(authHeaders())
          .expect(200);
        expect(detail.body.is_reconciled).toBe(true);

        const undo = await uncategorize(locked.id).expect(400);
        expect(undo.body.errors[0].type).toBe(
          'BANK_RECONCILIATION_TRANSACTION_LOCKED',
        );
        const bulkUndo = await request(app.getHttpServer())
          .delete('/banking/categorize/bulk')
          .query({ uncategorizedTransactionIds: [withdrawal.id, locked.id] })
          .set(authHeaders())
          .expect(400);
        expect(bulkUndo.body.errors[0].type).toBe(
          'BANK_RECONCILIATION_TRANSACTION_LOCKED',
        );
        expect((await getFeedRow()).categorizeRefId).toBe(firstCashflowId);
        const feed = await getFeedRow(locked.id);
        expect(feed.categorized).toBeTruthy();
        expect(feed.categorizeRefId).toBe(lockedCashflowId);
        expect(feed.categorizeRefType).toBe('CashflowTransaction');
        expect(await getCashflows()).toHaveLength(2);
        expect(await getEntries()).toHaveLength(4);
        expect(await getBankState()).toEqual(posted);
        expect(deletionSync).not.toHaveBeenCalled();
      } finally {
        deletionSync.mockRestore();
        await BankReconciliation.query(db).deleteById(reconciliation.id);
      }
    });

    it('protects matched and reconciled cashflows and permits manual deletion after unmatching', async () => {
      const before = await getBankState();
      const created = await request(app.getHttpServer())
        .post('/banking/transactions')
        .set(authHeaders())
        .send({
          date: withdrawal.date,
          cashflowAccountId: withdrawal.accountId,
          creditAccountId: 1020,
          amount: 72,
          transactionType: 'other_expense',
          description: 'Manual withdrawal',
          referenceNo,
          branchId: 1,
          publish: true,
        })
        .expect(201);
      const id = created.body.id;
      const path = `/banking/transactions/${id}`;
      /**
       * Reads the same detail the drawer uses to choose its action.
       */
      const detail = () =>
        request(app.getHttpServer()).get(path).set(authHeaders()).expect(200);
      /**
       * Deletes the accounting record by its own ID.
       */
      const remove = () =>
        request(app.getHttpServer()).delete(path).set(authHeaders());
      /**
       * Unlinks the statement entry while keeping the posted withdrawal.
       */
      const unmatch = () =>
        request(app.getHttpServer())
          .patch(`/banking/matching/unmatch/${withdrawal.id}`)
          .set(authHeaders());

      await request(app.getHttpServer())
        .post('/banking/matching/match')
        .set(authHeaders())
        .send({
          uncategorizedTransactions: [withdrawal.id],
          matchedTransactions: [
            { referenceType: 'CashflowTransaction', referenceId: id },
          ],
        })
        .expect(201);
      expect((await detail()).body).toMatchObject({
        status: 'matched',
        uncategorized_transaction_id: withdrawal.id,
      });
      expect((await remove().expect(400)).body.errors[0].type).toBe(
        'CANNOT_DELETE_TRANSACTION_MATCHED',
      );
      const reconciliation = await reconcile(id);
      try {
        expect((await unmatch().expect(400)).body.errors[0].type).toBe(
          'BANK_RECONCILIATION_TRANSACTION_LOCKED',
        );
      } finally {
        await BankReconciliation.query(db).deleteById(reconciliation.id);
      }
      await unmatch().expect(200);
      expect((await detail()).body).toMatchObject({
        status: 'manual',
        uncategorized_transaction_id: null,
        is_reconciled: false,
      });
      expect(await getEntries()).toHaveLength(2);
      const locked = await reconcile(id);
      try {
        expect((await remove().expect(400)).body.errors[0].type).toBe(
          'BANK_RECONCILIATION_TRANSACTION_LOCKED',
        );
        expect(await getCashflows()).toHaveLength(1);
        expect(await getEntries()).toHaveLength(2);
      } finally {
        await BankReconciliation.query(db).deleteById(locked.id);
      }
      await remove().expect(200);
      expect(await getBankState()).toEqual(before);
    });

    it('rejects an entire batch if a feed row is missing', async () => {
      await categorize([withdrawal.id, 0]).expect(404);
      expect((await getFeedRow()).categorized).toBeFalsy();
      expect(await getCashflows()).toHaveLength(0);
    });

    /** Keeps all selected withdrawals available when their shared journal fails. */
    it('leaves the feed unclaimed when ledger posting fails', async () => {
      const other = await createWithdrawal(-28);
      const ids = [withdrawal.id, other.id];
      const before = await getBankState();
      const afterInsert = AccountTransaction.prototype.$afterInsert;
      const entries = jest
        .spyOn(AccountTransaction.prototype, '$afterInsert')
        .mockImplementationOnce(afterInsert)
        .mockRejectedValueOnce(new Error('Second journal entry failed'));
      try {
        await categorize(ids).expect(500);
        expect(entries).toHaveBeenCalledTimes(2);
        for (const id of ids) {
          const row = await getFeedRow(id);
          expect(row.categorized).toBeFalsy();
          expect(row.categorizeRefId).toBeNull();
          expect(row.categorizeRefType).toBeNull();
        }
        expect(await getCashflows()).toHaveLength(0);
        expect(await getEntries()).toHaveLength(0);
        expect(await getBankState()).toEqual(before);
      } finally {
        entries.mockRestore();
      }
    });

    it('rolls back the posting if a feed row can no longer be claimed', async () => {
      /**
       * Reads the stored cashflow number to verify that rollback preserves it.
       */
      const nextNumber = () =>
        db('settings')
          .where({ group: 'cashflow', key: 'next_number' })
          .first('value');
      const before = await nextNumber();
      const other = await createWithdrawal(-28);
      app
        .get(EventEmitter2)
        .once(
          events.cashflow.onTransactionCategorizing,
          ({ trx }: { trx: Knex.Transaction }) =>
            UncategorizedBankTransaction.query(trx)
              .findById(withdrawal.id)
              .patch({ categorized: true }),
        );

      await categorize([withdrawal.id, other.id]).expect(400);
      expect((await getFeedRow()).categorized).toBeFalsy();
      expect((await getFeedRow(other.id)).categorized).toBeFalsy();
      expect(await getCashflows()).toHaveLength(0);
      expect(await getEntries()).toHaveLength(0);
      expect(await nextNumber()).toEqual(before);
    });
  });
});
