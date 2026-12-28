import type { Knex } from 'knex';

export type ChannelSyncResult = 'skipped' | 'more' | 'completed' | 'failed';

export interface ChannelSyncContext {
  source: 'manual' | 'preview' | 'worker' | 'webhook';
  syncType: 'orders' | 'stock';
}

/** Keep event names and reporting specific to the installed connector. */
export interface ChannelAnalytics {
  /** Report the final outcome of a scan or stock publication. */
  sync(result: 'completed' | 'failed', context: ChannelSyncContext): void;
  /** Report an order only when its posting transaction commits. */
  orderImported(trx: Knex.Transaction): void;
  /** Count only newly claimed refunds on the outer transaction. */
  refundsSynced(
    trx: Knex.Transaction,
    count: number,
    source: 'automatic' | 'manual',
  ): void;
}

/** Count terminal sync outcomes without treating an idle store, a continuation or a retry as a completed run. */
export async function runChannelSync(
  analytics: ChannelAnalytics | undefined,
  context: ChannelSyncContext,
  operation: () => Promise<ChannelSyncResult>,
  finalAttempt = true,
): Promise<boolean> {
  let result: ChannelSyncResult;
  try {
    result = await operation();
  } catch (error) {
    if (finalAttempt) analytics?.sync('failed', context);
    throw error;
  }
  if (result === 'completed' || result === 'failed')
    analytics?.sync(result, context);
  return result === 'more';
}
