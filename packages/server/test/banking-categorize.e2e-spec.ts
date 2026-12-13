import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { events } from '@/common/events/events';
import { AccountTransaction } from '@/modules/Accounts/models/AccountTransaction.model';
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

    /** Inserts a withdrawal visible to both concurrent requests. */
    const createWithdrawal = (amount: number) =>
      UncategorizedBankTransaction.query(db).insertAndFetch({
        date: '2024-01-01',
        amount,
        currencyCode: 'USD',
        accountId: 1000,
        referenceNo,
      });

    /** Reloads a feed row to check its committed categorization. */
    const getFeedRow = (id = withdrawal.id) =>
      UncategorizedBankTransaction.query(db).findById(id);

    /** Finds all cashflows for the request, including any orphaned postings. */
    const getCashflows = () => BankTransaction.query(db).where({ referenceNo });

    /** Finds every ledger entry created with the test reference. */
    const getEntries = () =>
      AccountTransaction.query(db).where({ referenceNumber: referenceNo });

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
      const feed = await getFeedRow();
      if (feed.categorized) {
        await request(app.getHttpServer())
          .delete(`/banking/categorize/${withdrawal.id}`)
          .set(authHeaders())
          .expect(200);
      }
      await UncategorizedBankTransaction.query(db)
        .where({ referenceNo })
        .delete();
    });

    /** Submits the selected withdrawals as a single expense. */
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

    /** Verifies that competing requests produce one cashflow and one bank credit. */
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

    it('rejects an entire batch if a feed row is missing', async () => {
      await categorize([withdrawal.id, 0]).expect(404);
      expect((await getFeedRow()).categorized).toBeFalsy();
      expect(await getCashflows()).toHaveLength(0);
    });

    it('rolls back the posting if a feed row can no longer be claimed', async () => {
      /** Reads the stored cashflow number to verify that rollback preserves it. */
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
