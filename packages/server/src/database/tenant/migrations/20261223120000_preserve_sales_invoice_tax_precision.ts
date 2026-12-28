import type { Knex } from 'knex';

/**
 * Match the invoice balance and ledger scale without reducing the existing integer range.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_invoices',
    /**
     * Preserve the third decimal of tax on invoices in currencies such as LYD.
     */
    (table) => {
      table.decimal('tax_amount_withheld', 14, 3).nullable().alter();
    },
  );
}

/**
 * Refuse to discard posted tax amounts when reverting to two decimal places.
 */
export async function down(knex: Knex): Promise<void> {
  const incompatible = await knex('sales_invoices')
    .whereRaw('tax_amount_withheld <> ROUND(tax_amount_withheld, 2)')
    .first('id');
  if (incompatible) {
    throw new Error(
      'Cannot reduce tax precision while invoices use a third decimal.',
    );
  }
  await knex.schema.alterTable(
    'sales_invoices',
    /**
     * Restore the previous precision only when all stored taxes fit.
     */
    (table) => {
      table.decimal('tax_amount_withheld', 13, 2).nullable().alter();
    },
  );
}
