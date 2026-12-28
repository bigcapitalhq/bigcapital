import type { Knex } from 'knex';

/**
 * Keep product tracking off for every store until the merchant opts in.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'sales_channel_products',
    /**
     * Retain product and variation matches across renames, retries and reconnections.
     */
    (table) => {
      table
        .integer('channel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('sales_channels')
        .onDelete('CASCADE');
      table.string('product_id', 64).notNullable();
      table
        .integer('item_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('items')
        .onDelete('CASCADE');
      table.primary(['channel_id', 'product_id']);
    },
  );
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Save the opt-in and the user authorizing future item creation.
     */
    (table) => {
      table.boolean('product_tracking_enabled').notNullable().defaultTo(false);
      table.integer('product_tracking_by').unsigned().nullable();
    },
  );
}

/**
 * Remove the tracking preference without deleting previously saved items.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Preserve the other connector preferences.
     */
    (table) =>
      table.dropColumns('product_tracking_enabled', 'product_tracking_by'),
  );
  await knex.schema.dropTableIfExists('sales_channel_products');
}
