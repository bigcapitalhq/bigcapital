const changeGoPlanPrice = require('../migration-helpers/changeGoPlanPrice');

/**
 * Offers Go at $180 per year for new subscriptions.
 */
exports.up = function (knex) {
  return changeGoPlanPrice(knex, 'go-annually', 90, 180);
};

/**
 * Restores the $90 offer without changing subscriptions created at $180.
 */
exports.down = function (knex) {
  return changeGoPlanPrice(knex, 'go-annually', 180, 90);
};
