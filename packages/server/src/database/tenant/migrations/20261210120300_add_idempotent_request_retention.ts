import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('idempotent_requests', (table) => {
    table
      .timestamp('completed_at', { precision: 3 })
      .notNullable()
      .defaultTo(knex.fn.now(3))
      .index('idempotent_requests_completed_at_index');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('idempotent_requests', (table) => {
    table.dropIndex('completed_at', 'idempotent_requests_completed_at_index');
    table.dropColumn('completed_at');
  });
}
