import { Transformer } from '@/modules/Transformer/Transformer';

export class GetSubscriptionsTransformer extends Transformer {
  /**
   * Includes display values for the subscription and its plan.
   * @returns {Array}
   */
  public includeAttributes = (): string[] => {
    return [
      'canceledAtFormatted',
      'endsAtFormatted',
      'startsAtFormatted',
      'statusFormatted',
      'stripeStatus',
      'cancelAtPeriodEnd',
      'planName',
      'planSlug',
      'planDescription',
      'planPrice',
      'planPriceCurrency',
      'planPriceFormatted',
      'planPeriod',
    ];
  };

  /**
   * Exclude attributes.
   * @returns {string[]}
   */
  public excludeAttributes = (): string[] => {
    return [
      'id',
      'plan',
      'lemonSubscriptionId',
      'stripeSubscriptionId',
      'stripePriceId',
    ];
  };

  /**
   * Retrieves the canceled at formatted.
   * @param subscription
   * @returns {string}
   */
  public canceledAtFormatted = (subscription) => {
    return subscription.canceledAt
      ? this.formatDate(subscription.canceledAt)
      : null;
  };

  /**
   * Retrieves the ends at date formatted.
   * @param subscription
   * @returns {string}
   */
  public endsAtFormatted = (subscription) => {
    return subscription.endsAt ? this.formatDate(subscription.endsAt) : null;
  };

  /**
   * Retrieves the starts at date formatted.
   * @param subscription
   * @returns {string}
   */
  public startsAtFormatted = (subscription) => {
    return subscription.startsAt
      ? this.formatDate(subscription.startsAt)
      : null;
  };

  /**
   * Retrieves the formatted subscription status.
   * @param subscription
   * @returns {string}
   */
  public statusFormatted = (subscription) => {
    const pairs = {
      canceled: 'subscription.status.canceled',
      active: 'subscription.status.active',
      inactive: 'subscription.status.inactive',
      expired: 'subscription.status.expired',
      past_due: 'subscription.status.past_due',
    };
    const translationKey = pairs[subscription.status];

    return translationKey ? this.context.i18n.t(translationKey) : '';
  };

  /**
   * Retrieves the subscription plan name.
   * @param subscription
   * @returns {string}
   */
  public planName(subscription) {
    return subscription.plan?.name;
  }

  /**
   * Retrieves the subscription plan slug.
   * @param subscription
   * @returns {string}
   */
  public planSlug(subscription) {
    return subscription.plan?.slug;
  }

  /**
   * Retrieves the subscription plan description.
   * @param subscription
   * @returns {string}
   */
  public planDescription(subscription) {
    return subscription.plan?.desc || null;
  }

  /**
   * Retrieves the subscription plan price.
   * @param subscription
   * @returns {number}
   */
  public planPrice(subscription) {
    return subscription.plan?.price;
  }

  /**
   * Retrieves the subscription plan price currency.
   * @param subscription
   * @returns {string}
   */
  public planPriceCurrency(subscription) {
    return subscription.plan?.currency;
  }

  /**
   * Retrieves the subscription plan formatted price.
   * @param subscription
   * @returns {string}
   */
  public planPriceFormatted(subscription) {
    return this.formatMoney(subscription.plan?.price, {
      currencyCode: subscription.plan?.currency,
      precision: 0,
    });
  }

  /**
   * Retrieves the subscription plan period.
   * @param subscription
   * @returns {string}
   */
  public planPeriod(subscription) {
    return subscription?.plan?.invoiceInterval;
  }
}
