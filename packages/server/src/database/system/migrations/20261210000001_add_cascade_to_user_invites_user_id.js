/**
 * Revoke pending invitations automatically when their system user is deleted.
 *
 * Invite tokens must never outlive the user they belong to, otherwise a removed
 * invitee could still accept their invitation. Explicit cleanup is performed by
 * `SyncTenantUserDeleteSubscriber`; this cascade is the database-level safety
 * net for any other deletion path.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('user_invites', (table) => {
    table.dropForeign(['user_id']);
  });
  await knex.schema.alterTable('user_invites', (table) => {
    table
      .foreign('user_id')
      .references('id')
      .inTable('users')
      .onDelete('CASCADE');
  });
};

exports.down = async (knex) => {
  await knex.schema.alterTable('user_invites', (table) => {
    table.dropForeign(['user_id']);
  });
  await knex.schema.alterTable('user_invites', (table) => {
    table.foreign('user_id').references('id').inTable('users');
  });
};
