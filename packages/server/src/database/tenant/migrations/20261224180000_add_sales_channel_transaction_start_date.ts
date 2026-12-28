import type { Knex } from 'knex';

/**
 * Keep existing sync positions until a workspace chooses a transaction start date.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Store the organization calendar day independently of the UTC polling cursor.
     */
    (table) => table.date('transaction_start_date').nullable(),
  );
}

/**
 * Remove only the configured lower bound, preserving the register and polling cursor.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Leave all other connector preferences intact.
     */
    (table) => table.dropColumn('transaction_start_date'),
  );
}
