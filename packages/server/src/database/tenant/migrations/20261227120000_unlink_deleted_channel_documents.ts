import type { Knex } from 'knex';
import { Model } from 'objection';

class ChannelRecord extends Model {
  static tableName = 'sales_channel_records';
  invoice_id: number | null;
  payment_id: number | null;
}

class Invoice extends Model {
  static tableName = 'sales_invoices';
}

class Payment extends Model {
  static tableName = 'payment_receives';
}

/** Clear links to previously deleted documents without releasing duplicate import claims. */
export async function up(knex: Knex): Promise<void> {
  await ChannelRecord.query(knex)
    .whereNotNull('invoice_id')
    .whereNotIn('invoice_id', Invoice.query(knex).select('id'))
    .patch({ invoice_id: null });
  await ChannelRecord.query(knex)
    .whereNotNull('payment_id')
    .whereNotIn('payment_id', Payment.query(knex).select('id'))
    .patch({ payment_id: null });

  await knex.schema.alterTable(
    ChannelRecord.tableName,
    /** Match the existing invoice index for lookups on every payment deletion. */
    (table) => table.index('payment_id'),
  );
}

/** Remove the lookup index without recreating dangling links. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    ChannelRecord.tableName,
    /** Leave the original invoice index in place. */
    (table) => table.dropIndex('payment_id'),
  );
}
