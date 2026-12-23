import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Knex } from 'knex';
import { UniqueViolationError } from 'objection';
import type {
  ChannelConnector,
  ChannelRules,
} from '@/modules/SalesChannels/ChannelConnector';
import { ChannelCredentialVault } from '@/modules/SalesChannels/ChannelCredentialVault';
import {
  fingerprint,
  type OrderSnapshot,
  previewWindow,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import type { ChannelPreviewDto } from '@/modules/SalesChannels/SalesChannel.dto';
import {
  checkVersion,
  SalesChannelsService,
} from '@/modules/SalesChannels/SalesChannels.service';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { StripeInvoicePaymentReceiptRepository } from '@/modules/StripePayment/repositories/StripeInvoicePaymentReceipt.repository';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import {
  type ConnectStripeChannelDto,
  restrictedKeyPattern,
} from './StripeChannel.dto';
import { StripeCheckoutClient } from './StripeCheckout.client';

const stripeRules: ChannelRules = {
  name: 'Stripe',
  acceptsCash: false,
  taxKey: /^s[a-f0-9]{32}$/,
  /** Collect all supported payments into a single Stripe clearing account. */
  gatewayIssue(methods) {
    if (methods.size !== 1 || !methods.has('stripe'))
      return 'Select a bank clearing account for Stripe.';
  },
  /** Recheck the stored payment identity when displaying and approving a sale. */
  orderIssue(order) {
    if (
      order.method !== 'stripe' ||
      order.sourceStatus !== 'paid' ||
      !order.orderId.startsWith('cs_live_') ||
      !order.transactionId.startsWith('pi_') ||
      order.refundTotal !== 0
    )
      return 'Only paid, unrefunded live Stripe Checkout sales can be posted.';
  },
};

@Injectable()
export class StripeConnector implements ChannelConnector {
  readonly provider = 'stripe';
  readonly rules = stripeRules;

  /** Keeps channel credentials separate from platform billing and invoice collection. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly config: ConfigService,
    private readonly vault: ChannelCredentialVault,
    private readonly client: StripeCheckoutClient,
    private readonly channels: SalesChannelsService,
    private readonly receipts: StripeInvoicePaymentReceiptRepository,
  ) {}

  /** Advertises manual setup only when the shared encryption key is configured. */
  settings(timezone: string) {
    return {
      provider: this.provider,
      timezone,
      configured: this.vault.isConfigured(),
      authorizationAvailable: false,
    };
  }

  /** Allows approved live sales only after the deployment explicitly enables posting. */
  postingEnabled(store?: SalesChannel) {
    return (
      !!store?.externalShopId &&
      !store.storeUrl.endsWith('/test') &&
      this.vault.isConfigured() &&
      this.config.get<string>('STRIPE_SALES_CHANNEL_POSTING_ENABLED') === 'true'
    );
  }

  /** Keeps pending Checkout payments visible without recognizing revenue. */
  isWaiting(status: string) {
    return status === 'unpaid';
  }

  /** Fits case-sensitive Checkout IDs in the register's 64-character unique key. */
  recordKey(orderId: string) {
    return fingerprint(this.provider, orderId);
  }

  /** Identifies the sale independently of mutable Checkout descriptions. */
  invoiceReference(channelId: number, orderId: string) {
    const prefix = 'Stripe ' + channelId + ' #';
    return (
      prefix +
      (prefix.length + orderId.length <= 255
        ? orderId
        : this.recordKey(orderId))
    );
  }

  /** Keeps claims stable when the workspace rotates its restricted key. */
  transactionClaim(_channelId: number, transactionId: string) {
    return fingerprint(this.provider, transactionId);
  }

  /** Binds each encrypted key to one workspace, account and test or live Dashboard. */
  private context(accountId: string, storeUrl: string) {
    return JSON.stringify([
      this.tenancy.getOrganizationId(),
      this.provider,
      accountId,
      storeUrl,
    ]);
  }

  /** Opens credentials only for the authenticated account and its original mode. */
  private restrictedKey(store: SalesChannel): string {
    const secret = this.vault.open(
      store.credentials,
      this.context(store.externalShopId, store.storeUrl),
    );
    if (
      !secret ||
      typeof secret !== 'object' ||
      !('restrictedKey' in secret) ||
      typeof secret.restrictedKey !== 'string' ||
      !restrictedKeyPattern.test(secret.restrictedKey) ||
      secret.restrictedKey.startsWith('rk_test_') !==
        store.storeUrl.endsWith('/test')
    )
      throw new ServiceUnavailableException('Reconnect the Stripe account.');
    return secret.restrictedKey;
  }

  /** Verifies a new key before atomically pinning the first live account or rotating its key. */
  async connect({ version, restrictedKey }: ConnectStripeChannelDto) {
    if (!this.vault.isConfigured())
      throw new ServiceUnavailableException(
        'Configure the sales channel encryption key.',
      );
    const db = this.tenantDb();
    const current = await SalesChannel.query(db).findOne({
      provider: this.provider,
    });
    checkVersion(current, version);
    const accountId = await this.client.verify(restrictedKey);
    const test = restrictedKey.startsWith('rk_test_');
    const storeUrl =
      'https://dashboard.stripe.com/' + accountId + (test ? '/test' : '');
    if (
      current &&
      !current.storeUrl.endsWith('/test') &&
      (test || current.externalShopId !== accountId)
    )
      throw new ConflictException(
        'Reconnect the original live Stripe account to preserve its sales history.',
      );
    const settings = {
      name: 'Stripe · ' + accountId,
      storeUrl,
      externalShopId: accountId,
      credentials: this.vault.seal(
        { restrictedKey },
        this.context(accountId, storeUrl),
      ),
      status: 'connected' as const,
      version: version + 1,
      previewId: null,
      lastSyncAt: null,
      // Test mappings must be confirmed again before a live sale can be approved.
      ...(current && current.storeUrl !== storeUrl && { mappings: null }),
    };
    if (current)
      return this.channels.updateVersion(this.provider, version, settings);
    try {
      await SalesChannel.query(db).insert({
        provider: this.provider,
        ...settings,
      });
    } catch (error) {
      if (error instanceof UniqueViolationError)
        throw new ConflictException(
          'This workspace already has a Stripe account.',
        );
      throw error;
    }
  }

  /** Scans a bounded workspace calendar and flags payments already applied to native invoices. */
  async scan(store: SalesChannel, body: ChannelPreviewDto) {
    const metadata = await this.tenancy.getTenantMetadata();
    const timezone = metadata.timezone || 'UTC';
    const window = previewWindow(body, timezone);
    const orders = await this.client.scan(
      this.restrictedKey(store),
      window,
      timezone,
    );
    const used = await this.receipts.findInvoicePayments(
      this.tenantDb(),
      orders,
    );
    for (const order of orders) {
      if (used.has(order.orderId) || used.has(order.transactionId))
        order.issues.push(
          'This Stripe payment was already collected for a Bigcapital invoice.',
        );
    }
    return orders;
  }

  /** Refuses approval when a fresh read no longer proves the original live sale. */
  async currentSourceHash(store: SalesChannel, orderId: string) {
    const metadata = await this.tenancy.getTenantMetadata();
    const order = await this.client.read(
      this.restrictedKey(store),
      orderId,
      metadata.timezone || 'UTC',
    );
    if (
      order.orderId !== orderId ||
      order.issues.length ||
      this.rules.orderIssue(order)
    )
      throw new ConflictException(
        'The Stripe sale needs review. Refresh the preview.',
      );
    return order.sourceHash;
  }

  /** Reserves both identifiers against concurrent invoice webhooks in the posting transaction. */
  async reservePayment(order: OrderSnapshot, trx: Knex.Transaction) {
    const stripeEventId = 'sales-channel:' + this.recordKey(order.orderId);
    const claimed = await this.receipts.claim(
      {
        stripeEventId,
        stripeCheckoutSessionId: order.orderId,
        stripePaymentIntentId: order.transactionId,
      },
      trx,
    );
    if (!claimed)
      throw new ConflictException(
        'This Stripe payment has already been collected.',
      );
    /** Complete the receipt only when both native documents have been verified. */
    return (paymentId: number) =>
      this.receipts.linkPayment(stripeEventId, paymentId, trx);
  }
}
