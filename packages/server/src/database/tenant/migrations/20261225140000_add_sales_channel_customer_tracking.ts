import type { Knex } from 'knex';

/**
 * Keep customer imports off until a user authorizes them for a specific store.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'sales_channel_customers',
    /**
     * Retain registered buyers across order retries, email changes and reconnections.
     */
    (table) => {
      table
        .integer('channel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('sales_channels')
        .onDelete('CASCADE');
      table.string('external_id', 64).notNullable();
      table
        .integer('customer_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('contacts')
        .onDelete('CASCADE');
      table.primary(['channel_id', 'external_id']);
    },
  );
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Record the opt-in and the actor whose permissions authorize customer creation.
     */
    (table) => {
      table.boolean('customer_tracking_enabled').notNullable().defaultTo(false);
      table.integer('customer_tracking_by').unsigned().nullable();
    },
  );
}

/**
 * Remove tracking preferences and links while preserving customers and posted documents.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /**
     * Leave other store preferences untouched.
     */
    (table) =>
      table.dropColumns('customer_tracking_enabled', 'customer_tracking_by'),
  );
  await knex.schema.dropTableIfExists('sales_channel_customers');
}
