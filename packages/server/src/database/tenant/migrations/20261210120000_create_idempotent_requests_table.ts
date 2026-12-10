import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('idempotent_requests', (table) => {
    table.specificType('scope_key', 'char(64)').primary();
    table.specificType('request_hash', 'char(64)').notNullable();
    table.json('response').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('idempotent_requests');
}
