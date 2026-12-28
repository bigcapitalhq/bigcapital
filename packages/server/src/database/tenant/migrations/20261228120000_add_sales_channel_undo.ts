import type { Knex } from 'knex';

/**
 * Keep a posting's native accounting fingerprint and invalidate stale order decisions.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channel_records',
    /**
     * Older postings must be checked against their original order and mappings.
     */
    (table) => {
      table.string('posted_document_hash', 64).nullable();
      table.integer('decision_version').unsigned().notNullable().defaultTo(0);
    },
  );
}

/**
 * Drop undo metadata without changing existing posting or refund claims.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channel_records',
    /**
     * Preserve document links and exclusion decisions on rollback.
     */
    (table) => table.dropColumns('posted_document_hash', 'decision_version'),
  );
}
