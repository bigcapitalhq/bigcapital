import type { Knex } from 'knex';

/**
 * Remember the local name when a stock match or a retry depends on it.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channel_stock',
    /**
     * Existing SKU matches remain valid when an item is renamed.
     */
    (table) => table.string('item_name').nullable(),
  );
}

/**
 * Remove the name used for fallback matching without resetting SKU progress.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channel_stock',
    /**
     * Keep the original stock checkpoints.
     */
    (table) => table.dropColumn('item_name'),
  );
}
