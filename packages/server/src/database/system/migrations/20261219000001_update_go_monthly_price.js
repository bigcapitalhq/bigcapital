const changeGoPlanPrice = require('../migration-helpers/changeGoPlanPrice');

/**
 * Offers Go at $20 per month for new subscriptions.
 */
exports.up = function (knex) {
  return changeGoPlanPrice(knex, 'go-monthly', 10, 20);
};

/**
 * Restores the $10 offer without changing subscriptions created at $20.
 */
exports.down = function (knex) {
  return changeGoPlanPrice(knex, 'go-monthly', 20, 10);
};
