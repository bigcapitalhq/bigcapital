/**
 * Creates an empty table for installation-wide license credentials.
 */
exports.up = async function (knex) {
  await knex.schema.createTable(
    'enterprise_license',
    /**
     * Validation results live only in the server's memory.
     */
    (table) => {
      table.increments('id');
      table.string('slug').notNullable().defaultTo('primary').unique();
      table.text('encrypted_key').notNullable();
    },
  );
};

/**
 * Removes the installation's encrypted credential when rolling back.
 */
exports.down = function (knex) {
  return knex.schema.dropTableIfExists('enterprise_license');
};
