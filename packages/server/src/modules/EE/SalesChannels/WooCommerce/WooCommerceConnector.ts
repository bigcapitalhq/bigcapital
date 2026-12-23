import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import { UniqueViolationError } from 'objection';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type { ChannelPreviewDto } from '@/modules/SalesChannels/SalesChannel.dto';
import {
  checkVersion,
  SalesChannelsService,
} from '@/modules/SalesChannels/SalesChannels.service';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import {
  fingerprint,
  previewWindow,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import {
  AuthorizeWooCommerceDto,
  FinishWooCommerceDto,
  ConnectWooCommerceDto,
} from './WooCommerce.dto';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';
import { WooCommerceClient } from './WooCommerce.client';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';
import type { WooRefund } from './WooCommerce.types';
import { snapshotOrder } from './WooOrderPreview';
import { wooCommerceRules } from './WooCommerceRules';

@Injectable()
export class WooCommerceConnector implements ChannelConnector {
  readonly provider = 'woocommerce';
  readonly rules = wooCommerceRules;

  /** Binds credentials and pending approvals to the administrative session. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly authorization: WooCommerceAuthorizationService,
    private readonly channels: SalesChannelsService,
  ) {}

  /** Reports both manual and native authorization capabilities. */
  settings() {
    return {
      provider: this.provider,
      timezone: 'UTC',
      configured: this.secrets.isConfigured(),
      authorizationAvailable: this.authorization.available(),
    };
  }

  /** Allows reviewed WooCommerce sales subject to the shared posting permissions. */
  postingEnabled() {
    return true;
  }

  /** Keeps unpaid WooCommerce states out of the ready queue. */
  isWaiting(status: string) {
    return ['pending', 'on-hold', 'checkout-draft'].includes(status);
  }

  /** Names the invoice by immutable Woo ID, independent of the store's current label. */
  invoiceReference(channelId: number, orderId: string) {
    return 'WooCommerce ' + channelId + ' #' + orderId;
  }

  /** Preserves all existing WooCommerce transaction claims across reconnections. */
  transactionClaim(_channelId: number, transactionId: string) {
    return fingerprint(this.provider, transactionId);
  }

  /** Authenticates the tenant and store identity together with the encrypted keys. */
  private keyContext(url: string) {
    return JSON.stringify([
      this.tenancy.getOrganizationId(),
      this.provider,
      url,
    ]);
  }

  /** Identifies the administrator and organization behind a protected approval request. */
  private approvalOwner() {
    const userId = this.cls.get<number>('userId');
    if (!userId) throw new ForbiddenException();
    return JSON.stringify([this.tenancy.getOrganizationId(), userId]);
  }

  /** Validates the intended store before redirecting the administrator to WooCommerce. */
  async authorize(body: AuthorizeWooCommerceDto) {
    const { storeUrl, name } = await this.connectionSettings(body);
    return this.authorization.start(
      { storeUrl, name, version: body.version },
      this.approvalOwner(),
    );
  }

  /** Reuses the normal connection checks only after both parties have completed the flow. */
  async finishAuthorization(body: FinishWooCommerceDto) {
    const approved = await this.authorization.finish(
      body,
      this.approvalOwner(),
    );
    if (approved) await this.connect(approved);
  }

  /** Locks reconnections to the original store and the latest channel settings. */
  private async connectionSettings(body: AuthorizeWooCommerceDto) {
    const storeUrl = this.client.normalizeStoreUrl(body.storeUrl);
    const name = body.name.trim();
    if (!name) throw new BadRequestException('Enter a store name.');
    const current = await SalesChannel.query(this.tenantDb()).findOne({
      provider: this.provider,
    });
    checkVersion(current, body.version);
    if (current && current.storeUrl !== storeUrl)
      throw new ConflictException(
        'Reconnect the original store to preserve its order history.',
      );
    return { storeUrl, name, current };
  }

  /** Tests new credentials before atomically creating or rotating the store key. */
  async connect(body: ConnectWooCommerceDto) {
    const db = this.tenantDb();
    const { storeUrl, name, current } = await this.connectionSettings(body);
    const credentials = this.secrets.encrypt(body, this.keyContext(storeUrl));
    await this.client.probe(storeUrl, body);
    const settings = {
      name,
      storeUrl,
      credentials,
      status: 'connected' as const,
      version: body.version + 1,
    };
    if (current)
      return this.channels.updateVersion(this.provider, body.version, settings);
    try {
      await SalesChannel.query(db).insert({
        provider: this.provider,
        ...settings,
      });
    } catch (error) {
      if (error instanceof UniqueViolationError)
        throw new ConflictException('This workspace already has a store.');
      throw error;
    }
  }

  /** Scans both WooCommerce streams and fetches parents of refunds on older orders. */
  async scan(store: SalesChannel, body: ChannelPreviewDto) {
    const { from, to } = previewWindow(body);
    const { timezone } = await this.tenancy.getTenantMetadata();
    const keys = this.secrets.decrypt(
      store.credentials,
      this.keyContext(store.storeUrl),
    );
    const [orders, refunds] = await Promise.all([
      this.client.orders(store.storeUrl, keys, from, to),
      this.client.refunds(store.storeUrl, keys, from, to),
    ]);
    const byOrder = new Map<number, WooRefund[]>();
    const missing = new Set<number>();
    for (const refund of refunds) {
      if (!byOrder.has(refund.parent_id)) byOrder.set(refund.parent_id, []);
      byOrder.get(refund.parent_id).push(refund);
      missing.add(refund.parent_id);
    }
    for (const order of orders) missing.delete(order.id);
    if (missing.size > 20)
      throw new BadRequestException(
        'Too many earlier orders have refunds. Select a shorter date range.',
      );
    for (const id of missing)
      orders.push(await this.client.order(store.storeUrl, keys, String(id)));
    return orders.map(
      /** Preserve refund evidence even if the parent order reports an older state. */
      (order) =>
        snapshotOrder(order, byOrder.get(order.id) ?? [], timezone || 'UTC', {
          from,
          to,
        }),
    );
  }

  /** Revalidates the Woo order before entering the tenant posting transaction. */
  async currentSourceHash(store: SalesChannel, orderId: string) {
    const credentials = this.secrets.decrypt(
      store.credentials,
      this.keyContext(store.storeUrl),
    );
    return fingerprint(
      await this.client.order(store.storeUrl, credentials, orderId),
    );
  }
}
