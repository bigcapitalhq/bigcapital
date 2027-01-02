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

  const rows = {
    opening: [{ itemId: 1, quantity: 6 }],
    IN: [{ itemId: 1, cost: 100 }],
    OUT: [{ itemId: 1, cost: 40 }],
  };

  /** Loads the opening balances from the rows above and records the queries. */
  const loadOpeningBalances = async () => {
    const queries: { sql: string; bindings: unknown[] }[] = [];
    const db = knex({ client: 'mysql2' });

    db.client.acquireConnection = async () => ({});
    db.client.releaseConnection = async () => {};
    db.client._query = async (_connection, query) => {
      queries.push(query);
      const direction = ['IN', 'OUT'].find((name) =>
        query.bindings.includes(name),
      );
      return { ...query, response: [rows[direction ?? 'opening'], []] };
    };
    const repository = new InventoryItemDetailsRepository();
    (repository as any).inventoryTransactionModel = () =>
      InventoryTransaction.bindKnex(db);
    repository.setFilter(filter);
    await repository.initOpeningBalanceTransactions();

    return { repository, queries };
  };

  it('values the opening stock at the cost of issues, not their selling rate', async () => {
    const { repository } = await loadOpeningBalances();
    const report = new InventoryDetails(
      filter,
      repository,
      {} as any,
      {} as any,
    );
    const opening = report.getItemOpeingValuation({ id: 1 } as any);

    expect(opening.quantity.number).toBe(6);
    expect(opening.value.number).toBe(60);
  });

  it('filters the opening costs by the report period and locations', async () => {
    const { queries } = await loadOpeningBalances();

    const costQueries = queries.filter(({ sql }) =>
      sql.includes('inventory_cost_lot_tracker'),
    );

    expect(costQueries).toHaveLength(2);
    costQueries.forEach(({ sql, bindings }) => {
      expect(sql).toMatch(/`date` <= \?/);
      expect(sql).toMatch(/`branchId` in \(\?\)/);
      expect(sql).toMatch(/`warehouseId` in \(\?\)/);
      expect(bindings).toEqual(expect.arrayContaining(['2026-01-02', 7, 9]));
    });
  });
});
