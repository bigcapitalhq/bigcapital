import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('batch_warehouse_balances', (table) => {
    table.dropColumns('created_at', 'updated_at');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('batch_warehouse_balances', (table) => {
    table.timestamps();
  });
}
