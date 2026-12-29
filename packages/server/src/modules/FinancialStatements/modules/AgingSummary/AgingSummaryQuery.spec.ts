import knex, { Knex } from 'knex';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { Bill } from '@/modules/Bills/models/Bill';

describe('Aging summary query modifiers', () => {
  let db: Knex;
  const asDate = '2026-01-01';

  beforeAll(() => {
    db = knex({ client: 'mysql2' });
  });

  afterAll(async () => {
    await db.destroy();
  });

  describe('A/R aging summary', () => {
    it.each([
      ['dueInvoicesFromDate', '>='],
      ['overdueInvoicesFromDate', '<'],
    ])(
      'filters delivered invoices as of the report date in %s',
      (modifier, operator) => {
        const { sql, bindings } = SaleInvoice.query(db)
          .modify(modifier, asDate)
          .toKnexQuery()
          .toSQL();

        expect(sql).toContain('`delivered_at` is not null');
        expect(sql).toContain(`\`due_date\` ${operator} ?`);
        expect(sql).toContain('`invoice_date` <= ?');
        expect(bindings).toEqual([asDate, asDate]);
      },
    );
  });

  describe('A/P aging summary', () => {
    it.each([
      ['dueBillsFromDate', '(`due_date` >= ? or `due_date` is null)'],
      ['overdueBillsFromDate', '`due_date` < ?'],
    ])(
      'filters opened bills as of the report date in %s',
      /**
       * Keeps the undated fallback inside the other report filters.
       */
      (modifier, dueDateFilter) => {
        const { sql, bindings } = Bill.query(db)
          .modify(modifier, asDate)
          .toKnexQuery()
          .toSQL();

        expect(sql).toContain('`opened_at` is not null');
        expect(sql).toContain(dueDateFilter);
        expect(sql).toContain('`bill_date` <= ?');
        expect(bindings).toEqual([asDate, asDate]);
      },
    );
  });
});
