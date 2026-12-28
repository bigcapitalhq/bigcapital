import type { Knex } from 'knex';
import { Model } from 'objection';
import { storeUrlHash } from '../../../modules/SalesChannels/storeUrlHash';

/** Maps only the connection identity needed by this migration. */
class Connection extends Model {
  static tableName = 'sales_channels';
  id: number;
  url: string;
  store_url_hash: string;
}

/**
 * Backfills the URL index in place without rewriting the URL used to decrypt existing keys.
 */
export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    Connection.tableName,
    /**
     * Allow existing stores to be populated before enforcing the new constraint.
     */
    (table) => table.string('store_url_hash', 64).nullable(),
  );
  const stores = await Connection.query(knex).select('id', 'store_url as url');
  for (const store of stores) {
    await Connection.query(knex)
      .findById(store.id)
      .patch({
        store_url_hash: storeUrlHash(store.url),
      });
  }
  await knex.schema.alterTable(
    Connection.tableName,
    /**
     * Establish the new unique identity before allowing multiple stores.
     */
    (table) => {
      table.string('store_url_hash', 64).notNullable().alter();
      table.unique(['provider', 'store_url_hash']);
      table.dropUnique(['provider']);
    },
  );
}

/**
 * Restore provider uniqueness first so rollback fails safely if multiple stores exist.
 */
export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable(
    Connection.tableName,
    /**
     * Preserve every connection when a rollback would lose history.
     */
    (table) => table.unique(['provider']),
  );
  await knex.schema.alterTable(
    Connection.tableName,
    /**
     * Retire the URL index only after restoring the original constraint.
     */
    (table) => {
      table.dropUnique(['provider', 'store_url_hash']);
      table.dropColumn('store_url_hash');
    },
  );
}
