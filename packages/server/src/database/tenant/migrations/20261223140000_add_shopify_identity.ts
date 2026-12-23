import type { Knex } from 'knex';

/** Preserves the original shop identity across URL changes and disconnects. */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /** Existing WooCommerce channels keep their URL-based identity. */
    (table) => {
      table.string('external_shop_id', 128).nullable();
    },
  );
}

/** Removes the Shopify identity column without touching native sales documents. */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'sales_channels',
    /** Restore the WooCommerce-only schema. */
    (table) => {
      table.dropColumn('external_shop_id');
    },
  );
}
