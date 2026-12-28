import type { Knex } from 'knex';

/**
 * Retains the two accounting claims for each store refund across scans and document deletion.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'sales_channel_refunds',
    /**
     * Never cascade a deleted credit or payment into a second import.
     */
    (table) => {
      table.increments('id');
      table
        .integer('channel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('sales_channels');
      table
        .integer('record_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('sales_channel_records');
      table.string('refund_id', 64).notNullable();
      table.string('credit_hash', 64).notNullable();
      table.integer('credit_note_id').unsigned().notNullable().unique();
      table.integer('credit_by').unsigned().notNullable();
      table.integer('refund_payment_id').unsigned().nullable().unique();
      table.integer('payment_by').unsigned().nullable();
      table.date('payment_date').nullable();
      table.unique(['channel_id', 'refund_id']);
    },
  );
}

/**
 * Removes refund links without deleting accounting documents.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('sales_channel_refunds');
}
