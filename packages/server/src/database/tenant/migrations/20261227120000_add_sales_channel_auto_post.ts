import type { Knex } from 'knex';

/**
 * Leave automatic posting off until a user authorizes it for this store.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Store the authorizing system user ID as the opt-in for background posting.
     */
    (table) => table.integer('auto_post_by').unsigned().nullable(),
  );
}

/**
 * Remove the preference without changing existing invoices, payments or import claims.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Keep all other channel settings intact.
     */
    (table) => table.dropColumn('auto_post_by'),
  );
}
