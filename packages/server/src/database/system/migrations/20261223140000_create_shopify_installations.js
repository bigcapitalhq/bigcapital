/** Reserves one active workspace per verified Shopify store across tenant databases. */
exports.up = async function (knex) {
  await knex.schema.createTable(
    'shopify_installations',
    /** Keep only routing and grant generation metadata in the system database. */
    (table) => {
      table.increments();
      table
        .bigInteger('tenant_id')
        .unsigned()
        .notNullable()
        .unique()
        .references('id')
        .inTable('tenants')
        .onDelete('CASCADE');
      table.string('shop_id', 128).notNullable().unique();
      table.string('generation', 36).notNullable();
      table.bigInteger('connected_at_ms').unsigned().notNullable();
    },
  );
};

/** Removes the system routing index after integrations have been disconnected. */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('shopify_installations');
};
