import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('batches', (table) => {
    table.decimal('quantity', 13, 3).nullable().alter();
  });

  if (await knex.schema.hasColumn('batches', 'source_transaction_type')) {
    // Preserve manual opening quantities. For receipt-backed batches, stock
    // already comes from the inventory movements.
    await knex('batches')
      .whereNotNull('source_transaction_type')
      .update({ quantity: null });

    await knex.schema.alterTable('batches', (table) => {
      table.dropColumns('source_transaction_type', 'source_transaction_id');
    });
  }
}

export async function down(knex: Knex): Promise<void> {
  if (!(await knex.schema.hasColumn('batches', 'source_transaction_type'))) {
    await knex.schema.alterTable('batches', (table) => {
      table.string('source_transaction_type', 50).nullable();
      table.integer('source_transaction_id').unsigned().nullable();
    });
  }

  await knex('batches').whereNull('quantity').update({ quantity: 0 });
  await knex.schema.alterTable('batches', (table) => {
    table.decimal('quantity', 13, 3).notNullable().defaultTo(0).alter();
  });
}
