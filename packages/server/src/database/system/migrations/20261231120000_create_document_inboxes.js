/** Routes each private receiving address to a single live workspace membership. */
exports.up = function (knex) {
  return knex.schema.createTable(
    'document_inboxes',
    /** Deleting the membership also revokes its address and automatic filing. */
    (table) => {
      table.increments('id');
      table
        .bigInteger('membership_id')
        .unsigned()
        .notNullable()
        .unique()
        .references('id')
        .inTable('user_tenants')
        .onDelete('CASCADE');
      table.string('alias', 40).notNullable().unique();
      table.boolean('enabled').notNullable().defaultTo(true);
      table.string('automatic_email').nullable();
      table.dateTime('automatic_since', { precision: 3 }).nullable();
      table.string('code_email').nullable();
      table.string('code_hash', 60).nullable();
      table.dateTime('code_sent_at').nullable();
      table.integer('code_attempts').unsigned().notNullable().defaultTo(0);
      table.timestamps(false, true);
    },
  );
};

/** Removes receiving addresses without changing existing memberships. */
exports.down = function (knex) {
  return knex.schema.dropTableIfExists('document_inboxes');
};
