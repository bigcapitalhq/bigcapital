/**
 * Upgrades installations that already ran the original single-row license migration.
 */
exports.up = async function (knex) {
  if (await knex.schema.hasColumn('enterprise_license', 'slug')) return;

  // Discard only the unused placeholder. An activated installation retains its encrypted key.
  await knex('enterprise_license').whereNull('encrypted_key').delete();
  await knex.schema.alterTable(
    'enterprise_license',
    /**
     * Assigns the primary slug to the existing credential and allows future inserts.
     */
    (table) => {
      table
        .specificType('id', 'int unsigned auto_increment')
        .notNullable()
        .alter();
      table.text('encrypted_key').notNullable().alter();
      table.string('slug').notNullable().defaultTo('primary').unique();
    },
  );
};

/**
 * The baseline migration already defines the same schema and owns its rollback.
 */
exports.down = async function () {};
