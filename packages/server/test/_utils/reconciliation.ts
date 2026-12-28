import { faker } from '@faker-js/faker';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import request = require('supertest');
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { app, orgainzationId } from '../init-app-test';
import { authHeaders } from './gl';

/**
 * Resolves the same tenant connection used by authenticated requests.
 */
export async function getTenantDb(): Promise<Knex> {
  const cls = app.get(ClsService);
  const tenantKnex = app.get<() => Knex>(TENANCY_DB_CONNECTION);
  return cls.run(async () => {
    cls.set('organizationId', orgainzationId);
    await cls.resolveProxyProviders([TENANCY_DB_CONNECTION]);
    return tenantKnex();
  });
}

/**
 * Sends an authenticated POST to the test tenant.
 */
export const post = (path: string, body: object) =>
  request(app.getHttpServer()).post(path).set(authHeaders()).send(body);

/**
 * Creates an isolated base-currency bank with no opening balance.
 */
export async function createBankAccount(): Promise<number> {
  const account = await post('/accounts', {
    accountType: 'bank',
    name: `Reconciliation ${faker.string.uuid()}`,
    code: faker.string.alphanumeric(6).toUpperCase(),
  }).expect(201);
  return account.body.id;
}

/**
 * Completes a one-day statement clearing exactly one GL row.
 */
export async function reconcileEntry(
  accountId: number,
  date: string,
  endingBalance: number,
  referenceType: string,
  referenceId: number,
  index: number,
): Promise<number> {
  const draft = await post('/banking/reconciliations', {
    accountId,
    startDate: date,
    endDate: date,
    endingBalance,
  }).expect(201);
  await post(`/banking/reconciliations/${draft.body.id}/finish`, {
    transactions: [{ referenceType, referenceId, index }],
  }).expect(201);
  return draft.body.id;
}

/**
 * Checks that a rejected change identifies the statement that must be undone.
 */
export async function expectLocked(
  attempt: request.Test,
  reconciliationId: number,
): Promise<void> {
  const result = await attempt.expect(400);
  expect(result.body.errors[0]).toMatchObject({
    type: 'BANK_RECONCILIATION_TRANSACTION_LOCKED',
    payload: { reconciliationId },
  });
}

/**
 * Releases the statement links through the public undo command.
 */
export async function undoReconciliation(
  reconciliationId: number,
): Promise<void> {
  await post(`/banking/reconciliations/${reconciliationId}/undo`, {}).expect(
    201,
  );
}
