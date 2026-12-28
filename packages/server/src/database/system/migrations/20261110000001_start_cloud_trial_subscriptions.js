/**
 * Preserves the migration name in Knex history without granting new subscriptions.
 */
exports.up = async function () {};

/**
 * Leaves previously created billing records intact on rollback.
 */
exports.down = async function () {};
