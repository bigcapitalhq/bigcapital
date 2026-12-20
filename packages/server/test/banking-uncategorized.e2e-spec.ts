import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import request = require('supertest');
import { PlaidItem } from '@/modules/BankingPlaid/models/PlaidItem';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';

describe('Banking Uncategorized Transactions (e2e)', () => {
  it('stores a large three-decimal transaction and a full Plaid cursor together', async () => {
    const cls = app.get(ClsService);
    const tenantKnex = app.get<() => Knex>(TENANCY_DB_CONNECTION);
    await cls.run(async () => {
      cls.set('organizationId', orgainzationId);
      await cls.resolveProxyProviders([TENANCY_DB_CONNECTION]);
      const trx = await tenantKnex().transaction();
      try {
        const amount = -1_000_000.125;
        const lastCursor = 'x'.repeat(256);
        const transaction = await UncategorizedBankTransaction.query(
          trx,
        ).insertAndFetch({ amount, currencyCode: 'KWD' });
        const item = await PlaidItem.query(trx).insertAndFetch({ lastCursor });

        expect(transaction.amount).toBe(amount);
        expect(item.lastCursor).toBe(lastCursor);
      } finally {
        await trx.rollback();
      }
    });
  });

  it('/banking/uncategorized/:uncategorizedTransactionId (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/banking/uncategorized/1')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader);

    // A transaction only exists when bank data was synced into the organization.
    expect([200, 404]).toContain(response.status);
  });

  it('/banking/uncategorized/accounts/:accountId (GET)', () => {
    return request(app.getHttpServer())
      .get('/banking/uncategorized/accounts/1')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/banking/uncategorized/autofill (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/banking/uncategorized/autofill')
      .query({ uncategorizedTransactionIds: [1] })
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader);

    // Autofill only returns values for transactions synced into the organization.
    expect([200, 404]).toContain(response.status);
  });
});
