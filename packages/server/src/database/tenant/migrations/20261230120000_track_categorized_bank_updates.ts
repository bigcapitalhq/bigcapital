import type { Knex } from 'knex';

const tableName = 'uncategorized_cashflow_transactions';
const lookupIndex = 'bank_feed_plaid_account_lookup';

/** Preserve the original posting and the bank's latest revision side by side. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    tableName,
    /** Plaid IDs are case sensitive, including on tenants with legacy duplicates. */
    (table) => {
      table
        .string('plaid_transaction_id')
        .collate('utf8mb4_bin')
        .nullable()
        .alter();
      // Keep the existing unique constraint where present and index lookups on older tenants too.
      table.index(['plaid_transaction_id', 'account_id'], lookupIndex);
      table.json('pending_bank_update').nullable();
      table.dateTime('bank_updated_at').nullable();
      table.dateTime('bank_update_resolved_at').nullable();
    },
  );
}

/** Remove review metadata while retaining case-sensitive IDs that may now differ only by case. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    tableName,
    /** Leave all feed rows and the pre-existing unique constraint intact. */
    (table) => {
      table.dropIndex(['plaid_transaction_id', 'account_id'], lookupIndex);
      table.dropColumns(
        'pending_bank_update',
        'bank_updated_at',
        'bank_update_resolved_at',
      );
    },
  );
}
