import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import type {
  ChannelAnalytics,
  ChannelSyncContext,
} from '@/modules/SalesChannels/ChannelSync';

@Injectable()
export class WooCommerceAnalyticsService implements ChannelAnalytics {
  /** Publish WooCommerce activity through the application event bus. */
  constructor(private readonly emitter: EventEmitter2) {}

  /** Count a verified connection without sending store identifiers or credentials. */
  connected(reconnected: boolean) {
    trackWorkflow(this.emitter, 'WooCommerce store connected', {
      properties: { reconnected },
    });
  }

  /** Report terminal sync outcomes without webhook identifiers or provider errors. */
  sync(
    result: 'completed' | 'failed',
    { source, syncType }: ChannelSyncContext,
  ) {
    trackWorkflow(
      this.emitter,
      result === 'completed'
        ? 'WooCommerce sync completed'
        : 'WooCommerce sync failed',
      { properties: { source, syncType } },
    );
  }

  /** Report a newly posted order after the transaction commits. */
  orderImported(trx: Knex.Transaction) {
    trackWorkflow(this.emitter, 'WooCommerce order imported', { trx });
  }

  /** Bind new claims to the outer commit, even when a refund ran inside a savepoint. */
  refundsSynced(
    trx: Knex.Transaction,
    count: number,
    source: 'automatic' | 'manual',
  ) {
    for (let index = 0; index < count; index++) {
      trackWorkflow(this.emitter, 'WooCommerce refund synced', {
        trx,
        properties: { source },
      });
    }
  }
}
