import type { Knex } from 'knex';
import type { OrderSnapshot } from './ChannelOrderPreview';
import type { ChannelPreviewDto, SalesChannelDto } from './SalesChannel.dto';
import type { SalesChannel, SalesChannelProvider } from './models/SalesChannel';

/** Provider-specific evidence used by both preview and locked approval. */
export interface ChannelRules {
  readonly name: string;
  readonly taxKey: RegExp;
  readonly acceptsCash: boolean;
  /** Returns a mapping error when the connector requires specific payment methods. */
  gatewayIssue?(methods: ReadonlySet<string>): string | undefined;
  /** Checks provider payment evidence in addition to the common accounting checks. */
  orderIssue?(order: OrderSnapshot): string | undefined;
}

/** The authenticated controller supplies a connector, never a provider selected by request data. */
export interface ChannelConnector {
  readonly provider: SalesChannelProvider;
  readonly rules: ChannelRules;
  /** Reports connection options without reading any remote data. */
  settings(
    timezone: string,
  ): Pick<SalesChannelDto, 'configured' | 'authorizationAvailable'>;
  /** Reports whether this connector allows explicit posting. */
  postingEnabled(store?: SalesChannel): boolean;
  /** Identifies orders awaiting collection at the source. */
  isWaiting(status: string): boolean;
  /** Encodes external IDs that cannot be stored verbatim in the unique register key. */
  recordKey?(orderId: string): string;
  /** Names an invoice using the permanent order identity. */
  invoiceReference(channelId: number, orderId: string): string;
  /** Preserves the provider's payment deduplication scope. */
  transactionClaim(channelId: number, transactionId: string): string;
  /** Reads a complete channel preview before the shared register takes any locks. */
  scan(store: SalesChannel, body: ChannelPreviewDto): Promise<OrderSnapshot[]>;
  /** Revalidates the original provider order before entering the tenant posting transaction. */
  currentSourceHash(store: SalesChannel, orderId: string): Promise<string>;
  /** Reserves a payment shared with another import path and links it on successful posting. */
  reservePayment?(
    order: OrderSnapshot,
    trx: Knex.Transaction,
  ): Promise<(paymentId: number) => Promise<void>>;
  /** Removes an external installation binding when the local credential update alone is insufficient. */
  disconnect?(version: number): Promise<void>;
}
