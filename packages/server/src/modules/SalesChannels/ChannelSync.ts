import type { EventEmitter2 } from '@nestjs/event-emitter';
import { trackWorkflow } from '@/modules/EventsTracker/workflow-events';
import type { SalesChannelProvider } from './models/SalesChannel';

export type ChannelSyncResult = 'skipped' | 'more' | 'completed' | 'failed';

interface ChannelSyncContext {
  provider: SalesChannelProvider;
  source: 'manual' | 'preview' | 'worker' | 'webhook';
  syncType: 'orders' | 'stock';
  finalAttempt?: boolean;
}

/** Count terminal sync outcomes without treating an idle store, a continuation or a retry as a completed run. */
export async function runChannelSync(
  emitter: EventEmitter2,
  { provider, source, syncType, finalAttempt = true }: ChannelSyncContext,
  operation: () => Promise<ChannelSyncResult>,
): Promise<boolean> {
  const properties = { source, syncType };
  let result: ChannelSyncResult;
  try {
    result = await operation();
  } catch (error) {
    if (provider === 'woocommerce' && finalAttempt) {
      trackWorkflow(emitter, 'WooCommerce sync failed', { properties });
    }
    throw error;
  }
  if (provider === 'woocommerce') {
    if (result === 'completed') {
      trackWorkflow(emitter, 'WooCommerce sync completed', { properties });
    } else if (result === 'failed') {
      trackWorkflow(emitter, 'WooCommerce sync failed', { properties });
    }
  }
  return result === 'more';
}
