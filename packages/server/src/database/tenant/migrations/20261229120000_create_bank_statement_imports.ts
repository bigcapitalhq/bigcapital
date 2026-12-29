import type { Knex } from 'knex';

/** Stores each tenant's temporary bank statement scans and review rows. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'bank_statement_imports',
    /** Keep the cleanup record until the source file and provider jobs are removed. */
    (table) => {
      table.increments('id');
      table
        .integer('account_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('accounts')
        .onDelete('RESTRICT');
      table.integer('user_id').unsigned().notNullable();
      table.string('file_name').notNullable();
      table.string('file_key', 1024).nullable();
      table.string('mime_type', 100).notNullable();
      table.specificType('file_hash', 'char(64)').notNullable();
      table.string('status', 20).notNullable().defaultTo('uploaded');
      table.integer('attempt').unsigned().notNullable().defaultTo(1);
      table.integer('revision').unsigned().notNullable().defaultTo(1);
      table.string('provider_file_id').nullable();
      table.string('provider_job_id').nullable();
      table.dateTime('submitted_at').nullable();
      table.string('bank_name').nullable();
      table.string('currency_code', 3).nullable();
      table.date('statement_start_date').nullable();
      table.date('statement_end_date').nullable();
      table.decimal('opening_balance', 13, 3).nullable();
      table.decimal('closing_balance', 13, 3).nullable();
      table.json('usage').nullable();
      table.string('error_message').nullable();
      table.integer('row_count').unsigned().notNullable().defaultTo(0);
      table.dateTime('expires_at').notNullable();
      table.timestamps(false, true);

      table.index(
        ['account_id', 'user_id', 'id'],
        'bank_statement_imports_owner',
      );
      table.index(['account_id', 'file_hash'], 'bank_statement_imports_file');
      table.index('expires_at', 'bank_statement_imports_expiry');
    },
  );
  await knex.schema.createTable(
    'bank_statement_import_rows',
    /** Keep source evidence separate from editable values in printed order. */
    (table) => {
      table.increments('id');
      table
        .integer('import_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('bank_statement_imports')
        .onDelete('CASCADE');
      table.integer('row_index').unsigned().notNullable();
      table.date('date').nullable();
      table.text('description').nullable();
      table.text('reference_no').nullable();
      table.decimal('amount', 13, 3).nullable();
      table.decimal('balance', 13, 3).nullable();
      table.json('raw_data').notNullable();
      table.json('issues').notNullable();
      table.integer('page_number').unsigned().nullable();
      table.double('confidence').nullable();
      table.boolean('is_excluded').notNullable().defaultTo(false);
      table.timestamps(false, true);

      table.unique(
        ['import_id', 'row_index'],
        'bank_statement_import_rows_position',
      );
    },
  );
}

/** Removes review rows before dropping their parent scans. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('bank_statement_import_rows');
  await knex.schema.dropTableIfExists('bank_statement_imports');
}
