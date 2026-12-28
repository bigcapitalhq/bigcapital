import type { Knex } from 'knex';

/**
 * Keeps the scheduled scan position separate from manual previews and individual deliveries.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Store the next UTC epoch second and a generation for concurrent register writes.
     */
    (table) => {
      table.integer('sync_cursor').unsigned().nullable();
      table.integer('sync_revision').unsigned().notNullable().defaultTo(0);
    },
  );
}

/**
 * Removes only background scan state while retaining the entire order register.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Keep manual preview history, webhooks and posting claims intact.
     */
    (table) => table.dropColumns('sync_cursor', 'sync_revision'),
  );
}
