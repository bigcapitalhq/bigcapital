import type { Knex } from 'knex';

/** Keeps email metadata and private attachments separate from the shared document library. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'document_inbox_messages',
    /** Deduplicate deliveries using Resend's immutable email ID. */
    (table) => {
      table.increments('id');
      table.integer('inbox_id').unsigned().notNullable();
      table.string('email_id', 64).notNullable();
      table.string('sender').notNullable();
      table.string('subject').notNullable();
      table.dateTime('received_at', { precision: 3 }).notNullable();
      table.dateTime('expires_at').notNullable();
      table.boolean('automatic').notNullable();
      table.integer('omitted_count').unsigned().notNullable().defaultTo(0);
      table.timestamps(false, true);
      table.unique(['inbox_id', 'email_id'], 'inbox_delivery');
      table.index(['inbox_id', 'id'], 'inbox_owner');
      table.index('expires_at', 'inbox_expiry');
      table.index('created_at', 'inbox_rate');
    },
  );
  await knex.schema.createTable(
    'document_inbox_files',
    /** Record one outcome per attachment and release its object key when filed. */
    (table) => {
      table.increments('id');
      table
        .integer('message_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('document_inbox_messages')
        .onDelete('CASCADE');
      table.string('attachment_id', 64).notNullable();
      table.string('file_name').notNullable();
      table.string('mime_type', 100).notNullable();
      table.integer('size').unsigned().nullable();
      table.string('file_key').nullable();
      table.string('file_hash', 64).nullable();
      table.string('status', 20).notNullable();
      table.string('reason', 30).nullable();
      table.boolean('automatic').notNullable().defaultTo(false);
      table
        .integer('document_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('documents')
        .onDelete('SET NULL');
      table.timestamps(false, true);
      table.unique(['message_id', 'attachment_id'], 'inbox_attachment');
      table.index('file_hash', 'inbox_hash');
      table.index(['status', 'updated_at'], 'inbox_recovery');
    },
  );
}

/** Removes only the private inbox data, preserving filed documents. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('document_inbox_files');
  await knex.schema.dropTableIfExists('document_inbox_messages');
}
