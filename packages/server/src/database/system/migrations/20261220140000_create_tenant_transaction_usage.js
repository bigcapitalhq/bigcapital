/**
 * Keeps the Cloud allowance and its transaction identities in the billing database.
 */
exports.up = async function (knex) {
  await knex.schema.createTable(
    'tenant_transaction_usage',
    /**
     * Serializes competing saves on one counter per organization.
     */
    (table) => {
      table
        .bigInteger('tenant_id')
        .unsigned()
        .primary()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      table.integer('used').unsigned().notNullable().defaultTo(0);
    },
  );
  await knex.schema.createTable(
    'tenant_transaction_usage_records',
    /**
     * Tracks references and their refundable units, including zero-cost bank documents.
     */
    (table) => {
      table
        .bigInteger('tenant_id')
        .unsigned()
        .notNullable()
        .references('tenant_id')
        .inTable('tenant_transaction_usage')
        .onDelete('CASCADE');
      table.string('usage_key', 80).notNullable();
      table.integer('units').unsigned().notNullable();
      table.primary(['tenant_id', 'usage_key']);
    },
  );
};

/**
 * Removes only the system usage tables, leaving the accounting records intact.
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('tenant_transaction_usage_records');
  await knex.schema.dropTableIfExists('tenant_transaction_usage');
};
