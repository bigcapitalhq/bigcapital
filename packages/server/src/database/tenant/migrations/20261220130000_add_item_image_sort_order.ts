import type { Knex } from 'knex';

/**
 * Save each thumbnail's position while preserving the default order for existing items.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'items_images',
    /**
     * Leave library images and images without an explicit position unranked.
     */
    (table) => {
      table.integer('sort_order').unsigned().nullable();
    },
  );
}

/**
 * Remove the position column without changing any item links or files.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'items_images',
    /**
     * Return to role-based display order.
     */
    (table) => {
      table.dropColumn('sort_order');
    },
  );
}
