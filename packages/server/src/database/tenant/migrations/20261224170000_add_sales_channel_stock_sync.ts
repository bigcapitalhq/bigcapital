import type { Knex } from 'knex';

/**
 * Keeps outbound stock disabled until a merchant explicitly opts in.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'sales_channel_stock',
    /**
     * Record each published balance separately from order imports and their cursor.
     */
    (table) => {
      table
        .integer('channel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('sales_channels')
        .onDelete('CASCADE');
      table
        .integer('item_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('items')
        .onDelete('CASCADE');
      table.primary(['channel_id', 'item_id']);
      table.integer('stock_sync_version').unsigned().notNullable();
      table.string('sku').notNullable();
      table.integer('quantity').unsigned().notNullable();
      table.dateTime('retry_at').nullable();
    },
  );
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * A non-null version identifies the latest opt-in, independent of later settings changes.
     */
    (table) => table.integer('stock_sync_version').unsigned().nullable(),
  );
}

/**
 * Removes only outbound stock preferences and progress.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Prevent new jobs from accessing stock progress before removing it.
     */
    (table) => table.dropColumn('stock_sync_version'),
  );
  await knex.schema.dropTableIfExists('sales_channel_stock');
}
