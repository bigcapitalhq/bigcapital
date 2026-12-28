import type { ChannelAnalytics, ChannelSyncResult } from './ChannelSync';
import type { ChannelCapabilities } from './ChannelCapabilities';
import type { OrderSnapshot, previewWindow } from './ChannelOrderPreview';
import type { ChannelPreviewDto, SalesChannelDto } from './SalesChannel.dto';
import type { SalesChannelProvider } from './ChannelIdentifiers';
import type { SalesChannel } from './models/SalesChannel';

/** Restrict a posting check to a webhook order or the register rows just restored. */
export type ChannelAutoPostSelection =
  | { orderId: string }
  | { recordIds: number[] };

/** Describes a product from one incoming order without changing the saved accounting evidence. */
export interface ChannelProduct {
  orderId: string;
  productId: string;
  name: string;
  sku: string;
  sellPrice?: number;
  sellDescription?: string;
}

/**
 * Keep provider gateway IDs in snapshots and derive their accounting treatment at review time.
 */
export type ChannelPaymentMethod = {
  readonly label: string;
  readonly searchAliases?: readonly string[];
} & (
  | { readonly kind: 'clearing' }
  | { readonly kind: 'cashOnDelivery'; readonly referenceSuffix: string }
);

export type ChannelPaymentKind = ChannelPaymentMethod['kind'] | 'unsupported';

/** Provider-specific evidence used by both preview and locked approval. */
export interface ChannelRules {
  readonly name: string;
  readonly taxKey: RegExp;
  readonly refundKey: RegExp;
  readonly gatewayKey: RegExp;
  readonly paymentMethods: ReadonlyMap<string, ChannelPaymentMethod>;
}

/**
 * Provides normalized evidence for previews, incremental sync and approval.
 * Flag split payments and other unsupported financial scenarios in the snapshot's issues.
 */
export interface ChannelOrderSource {
  /** Reads a complete channel preview before the shared register takes any locks. */
  scan(store: SalesChannel, body: ChannelPreviewDto): Promise<OrderSnapshot[]>;
  /** Reads all changes in a half-open interval, including refunds on older orders. */
  scanWindow(
    store: SalesChannel,
    window: ReturnType<typeof previewWindow>,
  ): Promise<OrderSnapshot[]>;
  /** Revalidates the original provider order before entering the tenant posting transaction. */
  changedOrder(store: SalesChannel, orderId: string): Promise<OrderSnapshot>;
}

/** Supplies optional catalog data for tracked items. */
export interface ChannelProductSource {
  /** Retrieves item details for unlinked products before the register takes any locks. */
  load(store: SalesChannel, orders: OrderSnapshot[]): Promise<ChannelProduct[]>;
}

/** Publishes inventory only for connections that have opted in. */
export interface ChannelStockProvider {
  /** Publishes a batch and distinguishes idle work, continuation and terminal outcomes. */
  sync(channelId: number): Promise<ChannelSyncResult>;
}

/** The authenticated controller supplies a connector, never a provider selected by request data. */
export interface ChannelConnector {
  readonly provider: SalesChannelProvider;
  readonly capabilities: ChannelCapabilities;
  readonly orders: ChannelOrderSource;
  readonly products?: ChannelProductSource;
  readonly stock?: ChannelStockProvider;
  readonly analytics?: ChannelAnalytics;
  readonly rules: ChannelRules;
  /** Reports connection options without reading any remote data. */
  settings(): Pick<
    SalesChannelDto,
    'configured' | 'authorizationAvailable' | 'suggestedStoreUrl'
  >;
  /** Identifies orders awaiting collection at the source. */
  isWaiting(status: string): boolean;
  /** Names an invoice using the permanent order identity. */
  invoiceReference(channelId: number, orderId: string): string;
  /** Preserves the provider's payment deduplication scope. */
  transactionClaim(transactionId: string): string;
  /** Requests an immediate catch-up after a paused connection resumes. */
  requestSync(channelId: number): Promise<void>;
  /** Schedule initial or updated stock, preserving the originating organization after commit. */
  requestStockSync?(channelId: number, organizationId?: string): Promise<void>;
  /** Schedule a background readiness check after the triggering changes have committed. */
  requestAutoPost?(
    channelId: number,
    selection?: ChannelAutoPostSelection,
  ): Promise<void>;
  /** Removes the installation binding and credentials while retaining import history. */
  disconnect(store: SalesChannel): Promise<void>;
}
