import { knex } from 'knex';
import { InventoryTransaction } from './InventoryTransaction';

describe('InventoryTransaction', () => {
  it('orders by date, receipts before issues, then creation time and id', () => {
    const { sql } = InventoryTransaction.query(knex({ client: 'mysql' }))
      .modify('costingOrder')
      .toKnexQuery()
      .toSQL();

    expect(sql).toContain(
      "order by `date` ASC, FIELD(direction, 'IN', 'OUT'), `createdAt` ASC, `id` ASC",
    );
  });
});
