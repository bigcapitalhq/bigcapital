import knex from 'knex';
import { InventoryTransaction } from '@/modules/InventoryCost/models/InventoryTransaction';
import { getInventoryItemDetailsDefaultQuery } from './constant';
import { InventoryDetails } from './InventoryItemDetails';
import { InventoryItemDetailsRepository } from './InventoryItemDetailsRepository';

describe('InventoryItemDetailsRepository', () => {
  const filter = {
    ...getInventoryItemDetailsDefaultQuery(),
    fromDate: '2026-01-03',
    toDate: '2026-01-04',
    branchesIds: [7],
    warehousesIds: [9],
  };

  /** Loads the opening balances from the given rows and records the queries. */
  const loadOpeningBalances = async (responses: object[][]) => {
    const queries: { sql: string; bindings: unknown[] }[] = [];
    const db = knex({ client: 'mysql2' });

    db.client.acquireConnection = async () => ({});
    db.client.releaseConnection = async () => {};
    db.client._query = async (_connection, query) => {
      queries.push(query);
      return { ...query, response: [responses.shift(), []] };
    };
    const repository = new InventoryItemDetailsRepository();
    (repository as any).inventoryTransactionModel = () =>
      InventoryTransaction.bindKnex(db);
    repository.setFilter(filter);
    await repository.initOpeningBalanceTransactions();

    return { repository, queries };
  };

  it('values the opening stock at the cost of issues, not their selling rate', async () => {
    const { repository, queries } = await loadOpeningBalances([
      [{ itemId: 1, quantity: 6 }],
      [{ itemId: 1, value: 60 }],
    ]);
    const report = new InventoryDetails(
      filter,
      repository,
      {} as any,
      {} as any,
    );
    const opening = report.getItemOpeingValuation({ id: 1 } as any);

    expect(opening.quantity.number).toBe(6);
    expect(opening.value.number).toBe(60);
    expect(queries[1].sql).toContain('inventory_cost_lot_tracker');
    expect(queries[1].sql).toContain(
      "SUM(IF(`DIRECTION` = 'IN', `COST`, -`COST`)) AS `VALUE`",
    );
  });

  it('filters the opening costs by the report period and locations', async () => {
    const { queries } = await loadOpeningBalances([
      [{ itemId: 1, quantity: 6 }],
      [{ itemId: 1, value: 60 }],
    ]);

    expect(queries[1].sql).toMatch(/`date` <= \?/);
    expect(queries[1].sql).toMatch(/`branchId` in \(\?\)/);
    expect(queries[1].sql).toMatch(/`warehouseId` in \(\?\)/);
    expect(queries[1].bindings).toEqual(
      expect.arrayContaining(['2026-01-02', 7, 9]),
    );
  });
});
