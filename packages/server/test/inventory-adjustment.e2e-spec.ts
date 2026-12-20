import request = require('supertest');
import { faker } from '@faker-js/faker';
import { Account } from '@/modules/Accounts/models/Account.model';
import { InventoryItemsQuantitySyncService } from '@/modules/InventoryCost/commands/InventoryItemsQuantitySync.service';
import { app, AuthorizationHeader, orgainzationId } from './init-app-test';
import {
  authHeaders,
  expectBalanced,
  fetchLegs,
  sumCredits,
  sumDebits,
} from './_utils/gl';
import { getTenantDb, post } from './_utils/reconciliation';

export const createInventoryAdjustment = ({ itemId }) => ({
  date: '2020-01-01',
  type: 'increment',
  adjustmentAccountId: 1001,
  reason: faker.lorem.sentence(),
  description: faker.lorem.paragraph(),
  referenceNo: faker.string.alphanumeric(10),
  itemId,
  quantity: faker.number.int({ min: 1, max: 100 }),
  cost: faker.number.float({ min: 1, max: 1000 }),
  publish: true,

  warehouseId: 1,
  branchId: 1,
});

const makeItemRequest = () => ({
  name: faker.commerce.productName(),
  type: 'inventory',
  inventory_account_id: 1007,
});

describe('Inventory Adjustments (e2e)', () => {
  it.each(['one item', 'two items'])(
    'persists concurrent increments for %s sharing the same accounts',
    /** Exercises contention on the item row and on the two posting accounts. */
    async (scenario) => {
      const first = await post('/items', makeItemRequest()).expect(201);
      const second =
        scenario === 'one item'
          ? first
          : await post('/items', makeItemRequest()).expect(201);

      /** Posts a separate published adjustment for the given item. */
      const increment = (itemId: number) =>
        post(
          '/inventory-adjustments/quick',
          createInventoryAdjustment({ itemId }),
        ).expect(201);
      const adjustments = await Promise.all([
        increment(first.body.id),
        increment(second.body.id),
      ]);

      expect(adjustments[0].body.id).not.toEqual(adjustments[1].body.id);
      for (const { body } of adjustments) {
        await request(app.getHttpServer())
          .get(`/inventory-adjustments/${body.id}`)
          .set(authHeaders())
          .expect(200);
      }
    },
  );

  it.each(['account balance', 'item quantity'])(
    'rolls back a quick adjustment when the %s cannot be saved',
    /** Fails the first update and checks that none of the adjustment survives. */
    async (field) => {
      const item = await post('/items', makeItemRequest()).expect(201);
      const itemId = item.body.id;
      const adjustment = {
        ...createInventoryAdjustment({ itemId }),
        quantity: 1,
        cost: 5,
      };
      const update =
        field === 'account balance'
          ? jest.spyOn(Account.prototype, '$beforeUpdate')
          : jest.spyOn(
              InventoryItemsQuantitySyncService.prototype,
              'changeItemsQuantity',
            );
      update.mockRejectedValueOnce(
        new Error(`Deadlock while updating ${field}`),
      );

      try {
        await post('/inventory-adjustments/quick', adjustment).expect(500);
        expect(update).toHaveBeenCalledTimes(1);
      } finally {
        update.mockRestore();
      }

      const db = await getTenantDb();
      const { referenceNo } = adjustment;
      expect(
        await db('inventory_adjustments').where({ referenceNo }),
      ).toHaveLength(0);
      expect(
        await db('inventory_adjustments_entries').where({ itemId }),
      ).toHaveLength(0);
      expect(await db('inventory_transactions').where({ itemId })).toHaveLength(
        0,
      );
      expect(
        await db('accounts_transactions').where({
          referenceNumber: referenceNo,
        }),
      ).toHaveLength(0);
    },
  );

  it('/inventory-adjustments/quick (POST)', async () => {
    const itemResponse = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(makeItemRequest())
      .expect(201);

    const itemId = itemResponse.body.id;

    return request(app.getHttpServer())
      .post('/inventory-adjustments/quick')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createInventoryAdjustment({ itemId }))
      .expect(201);
  });

  it('/inventory-adjustments/:id (DELETE)', async () => {
    const itemResponse = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(makeItemRequest())
      .expect(201);

    const itemId = itemResponse.body.id;

    const inventoryAdjustmentResponse = await request(app.getHttpServer())
      .post('/inventory-adjustments/quick')
      .set('Authorization', AuthorizationHeader)
      .set('organization-id', orgainzationId)
      .send(createInventoryAdjustment({ itemId }))
      .expect(201);

    const inventoryAdjustmentId = inventoryAdjustmentResponse.body.id;

    return request(app.getHttpServer())
      .delete(`/inventory-adjustments/${inventoryAdjustmentId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/inventory-adjustments/:id (GET)', async () => {
    const itemResponse = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(makeItemRequest())
      .expect(201);

    const itemId = itemResponse.body.id;
    const inventoryAdjustmentResponse = await request(app.getHttpServer())
      .post('/inventory-adjustments/quick')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(createInventoryAdjustment({ itemId }))
      .expect(201);

    const inventoryAdjustmentId = inventoryAdjustmentResponse.body.id;

    return request(app.getHttpServer())
      .get(`/inventory-adjustments/${inventoryAdjustmentId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);
  });

  it('/inventory-adjustments/:id (PUT)', async () => {
    const itemResponse = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(makeItemRequest())
      .expect(201);

    const itemId = itemResponse.body.id;
    const inventoryAdjustmentResponse = await request(app.getHttpServer())
      .post('/inventory-adjustments/quick')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createInventoryAdjustment({ itemId }),
        publish: false,
      })
      .expect(201);

    const inventoryAdjustmentId = inventoryAdjustmentResponse.body.id;

    const editResponse = await request(app.getHttpServer())
      .put(`/inventory-adjustments/${inventoryAdjustmentId}`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createInventoryAdjustment({ itemId }),
        quantity: 5,
        cost: 100,
        publish: true,
      })
      .expect(200);

    expect(editResponse.body.quantity).toBeUndefined();
    expect(editResponse.body.entries[0].quantity).toBe(5);
    expect(editResponse.body.entries[0].cost).toBe(100);
  });

  it('/inventory-adjustments/:id/publish (PUT)', async () => {
    const itemResponse = await request(app.getHttpServer())
      .post('/items')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send(makeItemRequest())
      .expect(201);

    const itemId = itemResponse.body.id;
    const inventoryAdjustmentResponse = await request(app.getHttpServer())
      .post('/inventory-adjustments/quick')
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .send({
        ...createInventoryAdjustment({ itemId }),
        quantity: 10,
        cost: 50,
        publish: false,
      })
      .expect(201);

    const inventoryAdjustmentId = inventoryAdjustmentResponse.body.id;

    await request(app.getHttpServer())
      .put(`/inventory-adjustments/${inventoryAdjustmentId}/publish`)
      .set('organization-id', orgainzationId)
      .set('Authorization', AuthorizationHeader)
      .expect(200);

    // Publishing a draft increment adjustment should write the GL entries
    // once: debit inventory (1007) and credit adjustment (1001) by 500.
    const legs = await fetchLegs('InventoryAdjustment', inventoryAdjustmentId);
    const nonZeroLegs = legs.filter(
      (leg) => leg.debit.amount !== 0 || leg.credit.amount !== 0,
    );

    expect(nonZeroLegs).toHaveLength(2);
    expectBalanced(legs);
    expect(sumDebits(legs)).toBeCloseTo(500, 2);
    expect(sumCredits(legs)).toBeCloseTo(500, 2);
  });
});
