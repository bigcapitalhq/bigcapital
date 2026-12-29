import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('manual_journal_templates', (table) => {
    table.increments('id');
    table.string('name').notNullable();
    table.string('description').notNullable();
    table.string('reference').nullable();
    table.enum('basis', ['cash', 'accrual']).nullable();
    table.string('currency_code', 3).notNullable();
    table.boolean('enter_amount').notNullable().defaultTo(false);
    table.json('entries').notNullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('manual_journal_templates');
}
