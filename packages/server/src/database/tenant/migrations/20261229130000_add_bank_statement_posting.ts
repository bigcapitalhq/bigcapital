import type { Knex } from 'knex';

/** Records the posting result alongside the reviewed revision until the draft expires. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'bank_statement_imports',
    /** Keep the batch and confirmation choices available for safe request replay. */
    (table) => {
      table.boolean('is_repeated_file').notNullable().defaultTo(false);
      table.uuid('batch').nullable().unique();
      table.dateTime('posted_at').nullable();
      table.json('posting').nullable();
    },
  );
  await knex.schema.alterTable(
    'bank_statement_import_rows',
    /** Preserve the original transaction ID independently of subsequent feed changes. */
    (table) => {
      table.integer('transaction_id').unsigned().nullable();
    },
  );
}

/** Removes temporary posting metadata without changing the bank feed. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'bank_statement_import_rows',
    /** Remove the historical feed ID. */
    (table) => {
      table.dropColumn('transaction_id');
    },
  );
  await knex.schema.alterTable(
    'bank_statement_imports',
    /** Leave previously posted drafts read-only on older servers. */
    (table) => {
      table.dropColumns('is_repeated_file', 'batch', 'posted_at', 'posting');
    },
  );
}
