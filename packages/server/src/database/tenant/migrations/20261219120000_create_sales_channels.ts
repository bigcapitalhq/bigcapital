import type { Knex } from 'knex';

/**
 * Stores a tenant's store configuration and durable import identities for each channel.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'sales_channels',
    /**
     * Keep the original store identity and mappings when credentials are revoked.
     */
    (table) => {
      table.increments('id');
      table.string('provider', 32).notNullable().unique();
      table.string('name', 100).notNullable();
      table.string('store_url', 1024).notNullable();
      table.string('status', 20).notNullable();
      table.text('credentials').nullable();
      table.text('mappings').nullable();
      table.integer('version').unsigned().notNullable().defaultTo(1);
      table.dateTime('last_sync_at').nullable();
      table.string('preview_id', 36).nullable();
    },
  );

  await knex.schema.createTable(
    'sales_channel_records',
    /**
     * Preserve posting claims even if a native document is subsequently removed.
     */
    (table) => {
      table.increments('id');
      table
        .integer('channel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('sales_channels');
      table.string('order_id', 64).notNullable();
      table.string('preview_id', 36).notNullable().index();
      table.text('snapshot', 'mediumtext').notNullable();
      table.boolean('excluded').notNullable().defaultTo(false);
      table.integer('invoice_id').unsigned().nullable().index();
      table.integer('payment_id').unsigned().nullable();
      table.string('payment_claim', 64).nullable().unique();
      table.string('posted_hash', 64).nullable();
      table.integer('action_by').unsigned().nullable();
      table.dateTime('action_at').nullable();
      table.unique(['channel_id', 'order_id']);
    },
  );
}

/**
 * Removes the register before its parent connections.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('sales_channel_records');
  await knex.schema.dropTableIfExists('sales_channels');
}
