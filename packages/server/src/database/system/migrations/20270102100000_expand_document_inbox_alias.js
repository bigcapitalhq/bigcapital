/** Allow a custom prefix alongside the existing random suffix without changing any routes. */
exports.up = function (knex) {
  return knex.schema.alterTable(
    'document_inboxes',
    /** Preserve the unique index on the full local part. */
    (table) => {
      table.string('alias', 64).notNullable().alter();
    },
  );
};

/** Refuse to truncate a live address when rolling back to the original column width. */
exports.down = async function (knex) {
  const {
    DocumentInbox,
  } = require('../../../modules/DocumentInbox/models/DocumentInbox');
  const longAlias = await DocumentInbox.query(knex)
    .select('id')
    .where('alias', 'like', '_'.repeat(41) + '%')
    .first();
  if (longAlias) {
    throw new Error(
      'Shorten inbox prefixes to seven characters before rolling back.',
    );
  }
  await knex.schema.alterTable(
    'document_inboxes',
    /** Restore the original length once every existing address fits. */
    (table) => {
      table.string('alias', 40).notNullable().alter();
    },
  );
};
