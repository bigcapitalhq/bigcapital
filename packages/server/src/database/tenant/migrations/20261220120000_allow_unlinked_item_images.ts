import type { Knex } from 'knex';

/**
 * Keep uploaded pictures in the tenant's library until an item claims them.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    'items_images',
    /**
     * Preserve the existing item foreign key and its unsigned type.
     */
    (table) => {
      table.integer('item_id').unsigned().nullable().alter();
    },
  );
}

/**
 * Restore the required item reference without deleting library pictures.
 */
export async function down(knex: Knex): Promise<void> {
  const unlinked = await knex('items_images').whereNull('item_id').first('id');
  if (unlinked) {
    throw new Error(
      'Link unassigned item images before rolling back this migration.',
    );
  }
  await knex.schema.alterTable(
    'items_images',
    /**
     * Require the item reference on all subsequent inserts.
     */
    (table) => {
      table.integer('item_id').unsigned().notNullable().alter();
    },
  );
}
