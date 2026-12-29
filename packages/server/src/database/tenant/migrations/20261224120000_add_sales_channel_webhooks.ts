import type { Knex } from 'knex';

/**
 * Binds notifications to a connection and tracks changes awaiting the next preview.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Leave existing connections usable until a merchant approves webhooks.
     */
    (table) => {
      table.string('webhook_route', 256).nullable();
      table.string('pending_webhook', 64).nullable();
    },
  );
}

/**
 * Removes notification state without affecting orders, credentials or mappings.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Drop only the two notification fields.
     */
    (table) => table.dropColumns('webhook_route', 'pending_webhook'),
  );
}
