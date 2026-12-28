import type { Knex } from 'knex';

/**
 * Stores each organization's sending domains and independently verified mailboxes.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable(
    'mail_domains',
    /**
     * Keep the provider ID private and store the last known DNS results.
     */
    (table) => {
      table.increments('id');
      table.string('name', 253).notNullable().unique();
      table.string('resend_id', 64).nullable().unique();
      table.string('status', 32).notNullable().defaultTo('unconnected');
      table.json('records').nullable();
    },
  );
  await knex.schema.createTable(
    'mail_senders',
    /**
     * A unique nullable flag permits many secondary senders and one primary.
     */
    (table) => {
      table.increments('id');
      table
        .integer('domain_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('mail_domains')
        .onDelete('CASCADE');
      table.string('name', 100).notNullable();
      table.string('email', 254).notNullable().unique();
      table.boolean('is_primary').nullable().unique();
      table.boolean('verified').notNullable().defaultTo(false);
      table.string('code_hash', 60).nullable();
      table.dateTime('code_sent_at').nullable();
      table.integer('code_attempts').unsigned().notNullable().defaultTo(0);
    },
  );
}

/**
 * Removes the sender settings in foreign key order.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('mail_senders');
  await knex.schema.dropTableIfExists('mail_domains');
}
