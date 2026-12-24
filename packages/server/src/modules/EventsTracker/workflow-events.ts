import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';

export const WORKFLOW_EVENT = 'analytics.workflow';

export type WorkflowEvent =
  | 'Bank sync completed'
  | 'Bank sync failed'
  | 'Report exported'
  | 'WooCommerce store connected'
  | 'WooCommerce sync completed'
  | 'WooCommerce sync failed'
  | 'WooCommerce order imported'
  | 'WooCommerce refund synced'
  | 'Recurring schedule created'
  | 'Recurring schedule paused'
  | 'Recurring schedule resumed'
  | 'Recurring transaction generated'
  | 'Payment link opened'
  | 'Checkout started'
  | 'Subscription expired'
  | 'Document uploaded'
  | 'Document linked'
  | 'Document unlinked'
  | 'Document deleted'
  | 'AI conversation started'
  | 'AI question submitted'
  | 'AI response generated'
  | 'AI response failed'
  | 'Feature restriction encountered';

interface WorkflowOptions {
  properties?: Record<string, string | boolean | number>;
  /** Reserved for jobs and public actions with a verified owning workspace. */
  tenantId?: number;
  trx?: Knex.Transaction;
  uuid?: string;
}

export interface WorkflowPayload extends WorkflowOptions {
  event: WorkflowEvent;
}

/** Publish curated analytics without waiting for a subscriber or including the business payload. */
export function trackWorkflow(
  emitter: EventEmitter2,
  event: WorkflowEvent,
  options: WorkflowOptions = {},
): void {
  emitter.emit(WORKFLOW_EVENT, { event, ...options } satisfies WorkflowPayload);
}
