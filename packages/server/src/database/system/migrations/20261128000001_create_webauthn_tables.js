/**
 * WebAuthn (security keys and passkeys): per-user credentials and short-lived
 * single-use WebAuthn registration/authentication challenges.
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  await knex.schema.createTable('users_webauthn_credentials', (table) => {
    table.increments();
    table
      .integer('user_id')
      .unsigned()
      .notNullable()
      .index()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('name', 100).notNullable();
    table.string('credential_id', 512).notNullable().unique();
    table.text('public_key').notNullable();
    table.bigInteger('counter').unsigned().notNullable().defaultTo(0);
    table.string('transports', 255).nullable();
    table.string('device_type', 32).nullable();
    table.boolean('backed_up').notNullable().defaultTo(false);
    table.dateTime('last_used_at').nullable();
    table.timestamps();
  });

  await knex.schema.createTable('auth_webauthn_challenges', (table) => {
    table.increments();
    table.string('token_hash', 64).notNullable().unique();
    table
      .integer('user_id')
      .unsigned()
      .nullable()
      .index()
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
    table.string('purpose', 32).notNullable();
    table.string('challenge', 255).notNullable();
    table.boolean('remember_me').notNullable().defaultTo(false);
    table.dateTime('expires_at').notNullable().index();
    table.dateTime('consumed_at').nullable();
    table.dateTime('created_at').index();
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  await knex.schema.dropTableIfExists('auth_webauthn_challenges');
  await knex.schema.dropTableIfExists('users_webauthn_credentials');
};
