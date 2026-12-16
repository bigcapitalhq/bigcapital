/** Provides one installation-wide slot for the encrypted license key. */
exports.up = async function (knex) {
  await knex.schema.createTable(
    'enterprise_license',
    /** Validation results live only in the server's memory. */
    (table) => {
      table.integer('id').unsigned().primary();
      table.text('encrypted_key').nullable();
    },
  );
  await knex('enterprise_license').insert({ id: 1 });
};

/** Removes the installation's encrypted credential when rolling back. */
exports.down = function (knex) {
  return knex.schema.dropTableIfExists('enterprise_license');
};
