import { Model, mixin } from 'objection';
import * as moment from 'moment';
import { SubscriptionPeriod } from '../SubscriptionPeriod';
import { SystemModel } from '@/modules/System/models/SystemModel';
import { SubscriptionPaymentStatus } from '@/interfaces/SubscriptionPlan';
import { isCloudDeployment } from '@/utils/deployment';

export class PlanSubscription extends mixin(SystemModel) {
  public readonly lemonSubscriptionId!: string;
  public readonly stripeSubscriptionId!: string;
  public readonly stripeStatus!: string;
  public readonly stripePriceId!: string;
  public readonly cancelAtPeriodEnd!: boolean;
  public readonly slug: string;
  public readonly endsAt!: Date;
  public readonly startsAt!: Date;
  public readonly canceledAt!: Date;
  public readonly paymentStatus!: SubscriptionPaymentStatus;
  public readonly tenantId!: number;
  public readonly planId!: number;

  /**
   * Table name.
   */
  static get tableName() {
    return 'subscription_plan_subscriptions';
  }

  /**
   * Timestamps columns.
   */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Defined virtual attributes.
   */
  static get virtualAttributes() {
    return [
      'active',
      'inactive',
      'ended',
      'canceled',
      'status',
      'isPaymentFailed',
      'isPaymentSucceed',
    ];
  }

  /**
   * Modifiers queries.
   */
  static get modifiers() {
    return {
      /**
       * Returns current billing fields and hides local plans on Cloud deployments.
       */
      publicSubscriptions(builder) {
        builder.select(
          'slug',
          'tenantId',
          'planId',
          'startsAt',
          'endsAt',
          'canceledAt',
          'paymentStatus',
          'stripeStatus',
          'cancelAtPeriodEnd',
        );
        if (isCloudDeployment()) {
          builder.where(
            /**
             * Keeps both Stripe subscriptions and existing Lemon Squeezy plans.
             */
            (query) =>
              query
                .whereNotNull('stripeSubscriptionId')
                .orWhereNotNull('lemonSubscriptionId'),
          );
        }
      },

      /**
       * Restricts the query to subscriptions with an open period.
       */
      activeSubscriptions(builder) {
        builder.where(
          /**
           * Open-ended subscriptions have no final billing date.
           */
          (query) =>
            query.whereNull('ends_at').orWhere('ends_at', '>', new Date()),
        );
      },

      /**
       * Restricts the query to subscriptions whose period has ended.
       */
      inactiveSubscriptions(builder) {
        builder.modify('endedPeriod');
      },

      /**
       * Finds the requested subscription in the current organization.
       */
      subscriptionBySlug(builder, subscriptionSlug) {
        builder.where('slug', subscriptionSlug);
      },

      /**
       * Filters subscriptions by the end of their paid period.
       */
      endedPeriod(builder) {
        builder.where('ends_at', '<=', new Date());
      },

      /**
       * Filter the failed payment.
       * @param builder
       */
      failedPayment(builder) {
        builder.where('payment_status', SubscriptionPaymentStatus.Failed);
      },

      /**
       * Filter the succeed payment.
       * @param builder
       */
      succeedPayment(builder) {
        builder.where('payment_status', SubscriptionPaymentStatus.Succeed);
      },
    };
  }

  /**
   * Relations mappings.
   */
  static get relationMappings() {
    const { TenantModel } = require('../../System/models/TenantModel');
    const { Plan } = require('./Plan');

    return {
      /**
       * Plan subscription belongs to tenant.
       */
      tenant: {
        relation: Model.BelongsToOneRelation,
        modelClass: TenantModel,
        join: {
          from: 'subscription_plan_subscriptions.tenantId',
          to: 'tenants.id',
        },
      },

      /**
       * Plan description belongs to plan.
       */
      plan: {
        relation: Model.BelongsToOneRelation,
        modelClass: Plan,
        join: {
          from: 'subscription_plan_subscriptions.planId',
          to: 'subscription_plans.id',
        },
      },
    };
  }

  /**
   * Stripe allows access during payment retries as well as active billing periods.
   */
  static isStripeActive(status: string): boolean {
    return status === 'active' || status === 'past_due';
  }

  /**
   * Checks Stripe's status or the billing period for other subscriptions.
   */
  public active(): boolean {
    // Stripe is the source of truth for Cloud subscriptions. `past_due` is
    // intentionally treated as active to allow Stripe's dunning retries.
    return this.stripeStatus
      ? PlanSubscription.isStripeActive(this.stripeStatus)
      : !this.ended();
  }

  /**
   * Check if the subscription is inactive.
   * @return {Boolean}
   */
  public inactive() {
    return !this.active();
  }

  /**
   * Check if paid subscription period has ended.
   * @return {Boolean}
   */
  public ended() {
    return this.endsAt ? moment().isAfter(this.endsAt) : false;
  }

  /**
   * Check if the paid subscription has started.
   * @returns {Boolean}
   */
  public started() {
    return this.startsAt ? moment().isAfter(this.startsAt) : false;
  }

  /**
   * Check if the subscription is canceled.
   * @returns {boolean}
   */
  public canceled() {
    if (this.stripeStatus) {
      return this.stripeStatus === 'canceled';
    }
    return !!this.canceledAt;
  }

  /**
   * Retrieves the subscription status.
   * @returns {string}
   */
  public status() {
    if (this.stripeStatus) {
      if (this.stripeStatus === 'active') return 'active';
      if (this.stripeStatus === 'past_due' || this.stripeStatus === 'unpaid') {
        return 'past_due';
      }
      if (this.stripeStatus === 'canceled') return 'canceled';
      return 'inactive';
    }
    if (this.canceled()) return 'canceled';
    return this.active() ? 'active' : 'inactive';
  }

  /**
   * Set new period from the given details.
   * @param {string} invoiceInterval
   * @param {number} invoicePeriod
   * @param {string} start
   *
   * @return {Object}
   */
  static setNewPeriod(invoiceInterval: any, invoicePeriod: any, start?: any) {
    const period = new SubscriptionPeriod(
      invoiceInterval,
      invoicePeriod,
      start,
    );

    const startsAt = period.getStartDate();
    const endsAt = period.getEndDate();

    return { startsAt, endsAt };
  }

  /**
   * Renews subscription period.
   * @Promise
   */
  renew(invoiceInterval, invoicePeriod) {
    const { startsAt, endsAt } = PlanSubscription.setNewPeriod(
      invoiceInterval,
      invoicePeriod,
    );
    return this.$query().update({ startsAt, endsAt });
  }

  /**
   * Detarmines the subscription payment whether is failed.
   * @returns {boolean}
   */
  public isPaymentFailed() {
    return this.paymentStatus === SubscriptionPaymentStatus.Failed;
  }

  /**
   * Detarmines the subscription payment whether is succeed.
   * @returns {boolean}
   */
  public isPaymentSucceed() {
    return this.paymentStatus === SubscriptionPaymentStatus.Succeed;
  }
}
