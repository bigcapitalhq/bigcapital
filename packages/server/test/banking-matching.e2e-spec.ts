import { ClsService } from 'nestjs-cls';
import { randomUUID } from 'node:crypto';
import request = require('supertest');
import { CreateUncategorizedTransactionService } from '@/modules/BankingCategorize/commands/CreateUncategorizedTransaction.service';
import { MatchedBankTransaction } from '@/modules/BankingMatching/models/MatchedBankTransaction';
import { PlaidSyncDb } from '@/modules/BankingPlaid/command/PlaidSyncDB';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { authHeaders } from './_utils/gl';
import { createBankAccount, getTenantDb, post } from './_utils/reconciliation';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Banking Matching (e2e)', () => {
  it('/banking/matching/matched (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/banking/matching/matched')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader);

    // Matched transactions only exist when bank data was synced into the organization.
    expect([200, 404]).toContain(response.status);
  });

  it('/banking/matching/match (POST)', async () => {
    const response = await request(app.getHttpServer())
      .post('/banking/matching/match')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        uncategorizedTransactions: [1],
        matchedTransactions: [1],
      });

    // Matching only succeeds when bank data was synced into the organization.
    expect([200, 400, 404]).toContain(response.status);
  });

  /** Exercises the match endpoint between importing and removing a pending withdrawal. */
  it('rejects a pending match without changing the count or blocking Plaid removal', async () => {
    const db = await getTenantDb();
    const accountId = await createBankAccount();
    const cls = app.get(ClsService);
    const date = new Date('2024-01-01');
    /**
     * Reads the stored feed count for this isolated bank account.
     */
    const count = async () =>
      (await db('accounts').where({ id: accountId }).first())
        .uncategorizedTransactions;
    try {
      const cashflow = await BankTransaction.query(db).insert({
        cashflowAccountId: accountId,
        transactionType: 'OtherExpense',
        currencyCode: 'USD',
        amount: 72,
        date,
        publishedAt: date,
      });
      await cls.run(
        /**
         * Runs the feed services in the same tenant as the authenticated request.
         */
        async () => {
          cls.set('organizationId', orgainzationId);
          await cls.resolveProxyProviders();
          const sync = await app.resolve(PlaidSyncDb);
          const feed = app.get(CreateUncategorizedTransactionService);
          /**
           * Imports a withdrawal with its own Plaid ID at each stage.
           */
          const importWithdrawal = (pending: boolean) =>
            feed.create({
              accountId,
              date,
              currencyCode: 'USD',
              amount: -72,
              plaidTransactionId: randomUUID(),
              pending,
            });
          /**
           * Attempts to match a feed row to the same published withdrawal.
           */
          const match = (id: number) =>
            post('/banking/matching/match', {
              uncategorizedTransactions: [id],
              matchedTransactions: [
                {
                  referenceType: 'CashflowTransaction',
                  referenceId: cashflow.id,
                },
              ],
            });

          const pending = await importWithdrawal(true);
          expect(await count()).toBe(0);
          const response = await match(pending.id).expect(400);
          expect(response.body.errors[0]).toMatchObject({
            type: 'CANNOT_MATCH_PENDING_TRANSACTION',
            payload: { pendingTransactionsIds: [pending.id] },
          });
          expect(await count()).toBe(0);
          expect(
            await MatchedBankTransaction.query(db).where({
              uncategorizedTransactionId: pending.id,
            }),
          ).toHaveLength(0);

          await sync.syncRemoveTransactions([pending.plaidTransactionId]);
          expect(
            await UncategorizedBankTransaction.query(db).findById(pending.id),
          ).toBeUndefined();

          const posted = await importWithdrawal(false);
          expect(await count()).toBe(1);
          await match(posted.id).expect(201);
          expect(await count()).toBe(0);
        },
      );
    } finally {
      const feed = UncategorizedBankTransaction.query(db).where({ accountId });
      await MatchedBankTransaction.query(db)
        .whereIn('uncategorizedTransactionId', feed.clone().select('id'))
        .delete();
      await feed.delete();
      await BankTransaction.query(db)
        .where({ cashflowAccountId: accountId })
        .delete();
      await request(app.getHttpServer())
        .delete(`/accounts/${accountId}`)
        .set(authHeaders())
        .expect(200);
    }
  });

  it('/banking/matching/unmatch/:uncategorizedTransactionId (PATCH)', async () => {
    const response = await request(app.getHttpServer())
      .patch('/banking/matching/unmatch/1')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader);

    expect([200, 404]).toContain(response.status);
  });
});
