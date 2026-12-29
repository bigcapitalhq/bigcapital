/**
 * Changes one Go offer while keeping existing subscriptions linked to their original price.
 */
module.exports = async function changeGoPlanPrice(knex, slug, from, to) {
  const current = await knex('subscription_plans')
    .where({ slug, active: true, currency: 'USD', price: from })
    .first();
  if (!current) return;

  const archived = await knex('subscription_plans')
    .where({ slug: `${slug}-${to}-usd`, active: false })
    .first('id');

  // A fresh installation has no subscriptions or Stripe prices to preserve.
  if (!archived && !current.stripePriceId) {
    const subscription = await knex('subscription_plan_subscriptions')
      .where('plan_id', current.id)
      .first('id');
    if (!subscription) {
      await knex('subscription_plans')
        .where('id', current.id)
        .update({ price: to });
      return;
    }
  }

  // Stripe webhooks resolve the old plan by price ID, even after it leaves the catalog.
  const { id, ...plan } = current;
  await knex('subscription_plans')
    .where('id', id)
    .update({ slug: `${slug}-${from}-usd`, active: false });

  if (archived) {
    await knex('subscription_plans')
      .where('id', archived.id)
      .update({ slug, active: true });
  } else {
    await knex('subscription_plans').insert({
      ...plan,
      price: to,
      stripePriceId: null,
    });
  }
};
