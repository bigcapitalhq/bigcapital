import type { Knex } from 'knex';

/** Keeps suggestions and review outcomes separate from bank rules and postings. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'bank_categorization_suggestions',
    /** Index the latest proposal per feed row and remove it with the source. */
    (table) => {
      table.increments('id');
      table
        .integer('feed_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('uncategorized_cashflow_transactions')
        .onDelete('CASCADE');
      table.index(['feed_id', 'id']);
      table.string('input_version', 64).notNullable();
      table.string('source', 16).notNullable();
      table.string('transaction_type', 32).notNullable();
      table.integer('credit_account_id').unsigned().notNullable();
      table.integer('history_count').unsigned().nullable();
      table.string('model').nullable();
      table.string('outcome', 16).notNullable().defaultTo('pending');
      table.integer('reviewed_by').unsigned().nullable();
      table.integer('final_account_id').unsigned().nullable();
      table.timestamps();
    },
  );
}

/** Removes suggestion data without touching the bank feed or cashflows. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('bank_categorization_suggestions');
}
