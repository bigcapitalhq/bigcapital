import type { Knex } from 'knex';

const recordsTable = 'sales_channel_records';

/** Clear links to previously deleted documents without releasing duplicate import claims. */
export async function up(knex: Knex): Promise<void> {
  // Each left join returns the original ID for a surviving document and NULL for a missing one.
  await knex.raw(
    `
      UPDATE ?? AS r
      LEFT JOIN ?? AS i ON i.id = r.invoice_id
      LEFT JOIN ?? AS p ON p.id = r.payment_id
      SET r.invoice_id = i.id, r.payment_id = p.id
      WHERE (r.invoice_id IS NOT NULL AND i.id IS NULL)
         OR (r.payment_id IS NOT NULL AND p.id IS NULL)
    `,
    [recordsTable, 'sales_invoices', 'payment_receives'],
  );

  await knex.schema.alterTable(
    recordsTable,
    /** Match the existing invoice index for lookups on every payment deletion. */
    (table) => table.index('payment_id'),
  );
}

/** Remove the lookup index without recreating dangling links. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    recordsTable,
    /** Leave the original invoice index in place. */
    (table) => table.dropIndex('payment_id'),
  );
}
