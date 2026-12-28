import type { Knex } from 'knex';

/**
 * Match cashflow amount precision and store full-length Plaid sync cursors.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'uncategorized_cashflow_transactions',
    (table) => {
      table.decimal('amount', 13, 3).nullable().alter();
    },
  );
  await knex.schema.alterTable('plaid_items', (table) => {
    table.string('last_cursor', 256).nullable().alter();
  });
}

/**
 * Restore the original limits when all stored amounts and cursors fit.
 */
export async function down(knex: Knex): Promise<void> {
  // MariaDB commits each ALTER TABLE independently, so check both columns first.
  const incompatibleAmount = await knex('uncategorized_cashflow_transactions')
    .whereRaw('ABS(amount) > 999999.99 OR amount <> ROUND(amount, 2)')
    .first('id');
  const longCursor = await knex('plaid_items')
    .whereRaw('CHAR_LENGTH(last_cursor) > 255')
    .first('id');

  if (incompatibleAmount || longCursor) {
    console.warn(
      'Keeping the wider transaction amount and Plaid cursor columns to avoid data loss during rollback.',
    );
    return;
  }

  await knex.schema.alterTable('plaid_items', (table) => {
    table.string('last_cursor', 255).nullable().alter();
  });
  await knex.schema.alterTable(
    'uncategorized_cashflow_transactions',
    (table) => {
      table.decimal('amount', 8, 2).nullable().alter();
    },
  );
}
