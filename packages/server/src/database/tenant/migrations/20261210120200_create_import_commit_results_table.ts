import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('import_commit_results', (table) => {
    table.string('import_id').primary();
    table.text('result', 'longtext').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('import_commit_results');
}
