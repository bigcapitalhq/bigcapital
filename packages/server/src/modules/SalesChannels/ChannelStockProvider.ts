import type { SalesChannel } from './models/SalesChannel';

/** The current sellable balance and matching fields for one local inventory item. */
export interface ChannelStockBalance {
  readonly itemId: number;
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
}

/** The matching evidence needed to check local ownership of a remote inventory target. */
export interface ChannelStockTarget {
  readonly sku: string;
  readonly matchedBy: 'sku' | 'name';
}

/** Return false for a superseded balance or opt-out, and unmatched for a conflicting local item. */
export type ChannelStockCheck = (
  target: ChannelStockTarget,
) => Promise<boolean | 'unmatched'>;

/** Only a confirmed match may become a completed checkpoint. */
export type ChannelStockResult =
  | ChannelStockTarget['matchedBy']
  | 'unmatched'
  | 'stale';

/** Resolve a remote target, call canWrite immediately before publishing, and confirm the quantity. */
export type ChannelStockPublisher = (
  balance: ChannelStockBalance,
  canWrite: ChannelStockCheck,
) => Promise<ChannelStockResult>;

/** Publishes inventory only for connections that have opted in. */
export interface ChannelStockProvider {
  /** Bind credentials to one store for the lifetime of a single worker batch. */
  createPublisher(store: SalesChannel): ChannelStockPublisher;
}
