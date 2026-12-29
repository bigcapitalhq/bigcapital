import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('stripe_invoice_payment_receipts', (table) => {
    table.string('stripe_event_id').primary();
    table.string('stripe_checkout_session_id').notNullable();
    table.string('stripe_payment_intent_id').nullable();
    table.integer('payment_receive_id').unsigned().nullable();
    table.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    table.unique(
      'stripe_checkout_session_id',
      'stripe_invoice_checkout_unique',
    );
    table.unique(
      'stripe_payment_intent_id',
      'stripe_invoice_payment_intent_unique',
    );
    table
      .foreign('payment_receive_id', 'stripe_invoice_receipt_payment_fk')
      .references('id')
      .inTable('payment_receives')
      .onDelete('SET NULL');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('stripe_invoice_payment_receipts');
}
