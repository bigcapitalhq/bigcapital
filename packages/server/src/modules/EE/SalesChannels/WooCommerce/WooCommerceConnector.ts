import type { Ability } from '@casl/ability';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ClsService } from 'nestjs-cls';
import * as moment from 'moment-timezone';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UniqueViolationError } from 'objection';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import type {
  ChannelAutoPostSelection,
  ChannelConnector,
  ChannelProduct,
} from '@/modules/SalesChannels/ChannelConnector';
import type { ChannelPreviewDto } from '@/modules/SalesChannels/SalesChannel.dto';
import { checkVersion } from '@/modules/SalesChannels/utils/ChannelSettings.utils';
import { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import { storeUrlHash } from '@/modules/SalesChannels/storeUrlHash';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { SalesChannelProduct } from '@/modules/SalesChannels/models/SalesChannelProduct';
import {
  fingerprint,
  previewWindow,
} from '@/modules/SalesChannels/ChannelOrderPreview';
import {
  WooCommerceClient,
  WooCommerceScanLimit,
} from './client/WooCommerce.client';
import {
  AuthorizeWooCommerceDto,
  FinishWooCommerceDto,
  WooCommercePreferencesDto,
} from './dtos/WooCommerce.dto';
import {
  snapshotOrder,
  wooProductLines,
  type WooOrderSnapshot,
} from './orders/WooOrderPreview';
import { orderProduct } from './orders/WooOrderProduct';
import { WooCommerceAutoPostQueue } from './queues/WooCommerceAutoPostQueue.service';
import { WooCommerceSyncQueue } from './queues/WooCommerceSyncQueue.service';
import { WooCommerceAuthorizationService } from './services/WooCommerceAuthorization.service';
import { WooCommerceCredentialsService } from './services/WooCommerceCredentials.service';
import { WooCommerceDefaultMappings } from './services/WooCommerceDefaultMappings.service';
import { WooCommerceWebhooksService } from './services/WooCommerceWebhooks.service';
import type {
  WooCommerceCredentials,
  WooOrder,
  WooProduct,
  WooRefund,
} from './types/WooCommerce.types';
import { wooCommerceRules } from './WooCommerceRules';

@Injectable()
export class WooCommerceConnector implements ChannelConnector {
  readonly provider = 'woocommerce';
  readonly rules = wooCommerceRules;
  private readonly logger = new Logger(WooCommerceConnector.name);

  /**
   * Binds credentials and pending approvals to the administrative session.
   */
  constructor(
    @Inject(SalesChannel.name)
    private readonly salesChannelModel: TenantModelProxy<typeof SalesChannel>,

    @Inject(SalesChannelProduct.name)
    private readonly salesChannelProductModel: TenantModelProxy<
      typeof SalesChannelProduct
    >,

    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly authorization: WooCommerceAuthorizationService,
    private readonly channels: SalesChannelsApplication,
    private readonly hooks: WooCommerceWebhooksService,
    private readonly syncQueue: WooCommerceSyncQueue,
    private readonly autoPostQueue: WooCommerceAutoPostQueue,
    private readonly modules: ModuleRef,
  ) {}

  /**
   * Reports approval readiness and suggests the first allowed store for local development.
   */
  settings() {
    return {
      configured: this.secrets.isConfigured(),
      authorizationAvailable: this.authorization.available(),
      suggestedStoreUrl: this.client.suggestedStoreUrl,
    };
  }

  /**
   * Keeps unpaid WooCommerce states out of the ready queue.
   */
  isWaiting(status: string) {
    return ['pending', 'on-hold', 'checkout-draft'].includes(status);
  }

  /**
   * Names the invoice by immutable Woo ID, independent of the store's current label.
   */
  invoiceReference(channelId: number, orderId: string) {
    return 'WooCommerce ' + channelId + ' #' + orderId;
  }

  /**
   * Preserves all existing WooCommerce transaction claims across reconnections.
   */
  transactionClaim(transactionId: string) {
    return fingerprint(this.provider, transactionId);
  }

  /**
   * Identifies the administrator and organization behind a protected approval request.
   */
  private approvalOwner() {
    const userId = this.cls.get<number>('userId');
    if (!userId) throw new ForbiddenException();
    return JSON.stringify([this.tenancy.getOrganizationId(), userId]);
  }

  /**
   * Validates the intended store before redirecting the administrator to WooCommerce.
   */
  async authorize(body: AuthorizeWooCommerceDto, origin?: string) {
    const { storeUrl, name, current } = await this.connectionSettings(body);
    return this.authorization.start(
      { storeUrl, name, version: body.version, channelId: current?.id },
      this.approvalOwner(),
      origin,
    );
  }

  /**
   * Reuses the normal connection checks only after both parties have completed the flow.
   */
  async finishAuthorization(body: FinishWooCommerceDto, ability: Ability) {
    const { store, credentials } = await this.authorization.finish(
      body,
      this.approvalOwner(),
    );
    if (!credentials) return store.channelId ?? null;
    return this.connect({ ...store, ...credentials }, ability);
  }

  /**
   * Locks reconnections to the original store and the latest channel settings.
   */
  private async connectionSettings(body: AuthorizeWooCommerceDto) {
    const storeUrl = this.client.canonicalStoreUrl(body.storeUrl);
    const name = body.name.trim();
    if (!name) throw new BadRequestException('Enter a store name.');
    if (body.version === 0 && body.channelId === undefined) {
      const duplicate = await this.salesChannelModel()
        .query()
        .select('id')
        .findOne({
          provider: this.provider,
          storeUrlHash: storeUrlHash(storeUrl),
        });
      if (duplicate)
        throw new ConflictException(
          'This store already exists. Reconnect the existing store.',
        );
      return { storeUrl, name, current: undefined };
    }
    const current = await this.channels.store(this.provider, body.channelId);
    checkVersion(current, body.version);
    if (current && current.storeUrl !== storeUrl)
      throw new ConflictException(
        'Reconnect the original store to preserve its order history.',
      );
    return { storeUrl, name, current };
  }

  /**
   * Allows polling when WooCommerce cannot deliver hooks without replacing an existing live subscription.
   */
  private async registerHooks(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    current?: SalesChannel,
  ) {
    try {
      return await this.hooks.register(storeUrl, credentials);
    } catch (error) {
      if (
        current?.webhookRoute ||
        !(
          error instanceof BadGatewayException ||
          error instanceof BadRequestException
        )
      )
        throw error;
      this.logger.warn(
        'WooCommerce webhook setup failed. Scheduled sync will continue every 15 minutes.',
      );
      return { route: null, webhooks: undefined };
    }
  }

  /**
   * Starts a catch-up read after connecting or resuming, leaving the periodic scan as a fallback.
   */
  async requestSync(channelId: number) {
    try {
      await this.syncQueue.enqueueStore(
        this.tenancy.getOrganizationId(),
        channelId,
      );
    } catch {
      this.logger.warn(
        'Could not queue the initial WooCommerce sync. The next scheduled scan will retry.',
      );
    }
  }

  /**
   * Leave committed orders available for the next scheduled scan if Redis is unavailable.
   */
  async requestAutoPost(
    channelId: number,
    selection?: ChannelAutoPostSelection,
  ) {
    try {
      await this.autoPostQueue.enqueueCheck(
        this.tenancy.getOrganizationId(),
        channelId,
        selection,
      );
    } catch {
      this.logger.warn(
        'Could not queue WooCommerce automatic posting. The next scheduled scan will retry.',
      );
    }
  }

  /**
   * Checks the migration and native create permission before recording a tracking opt-in.
   */
  private trackingChange(
    type: 'product' | 'customer',
    current: boolean,
    enabled: boolean | undefined,
    canCreate: boolean,
  ) {
    if (enabled === undefined || enabled === !!current) return;
    if (current === undefined)
      throw new ConflictException(
        `Apply the ${type} tracking migration to this workspace first.`,
      );
    const actor = enabled ? this.cls.get<number>('userId') : null;
    if (enabled && (!canCreate || !actor))
      throw new ForbiddenException(
        type === 'product'
          ? 'Enabling Product Tracking requires permission to create items.'
          : 'Enabling Customer Tracking requires permission to create customers.',
      );
    return type === 'product'
      ? { productTrackingEnabled: enabled, productTrackingBy: actor }
      : { customerTrackingEnabled: enabled, customerTrackingBy: actor };
  }

  /**
   * Keep the original posting authorization until the store explicitly opts out.
   */
  private postingChange(
    store: SalesChannel,
    enabled: boolean | undefined,
    canPost: boolean,
  ) {
    if (enabled === undefined || enabled === !!store.autoPostBy) return;
    if (store.autoPostBy === undefined)
      throw new ConflictException(
        'Apply the automatic posting migration to this workspace first.',
      );
    const actor = enabled ? this.cls.get<number>('userId') : null;
    if (enabled && (!canPost || !actor))
      throw new ForbiddenException(
        'Automatic posting requires permission to create invoices and payments.',
      );
    return { autoPostBy: actor };
  }

  /**
   * Records who enabled posting or tracking, restarting order history only on date changes and stock publishing only on explicit opt-in.
   */
  async savePreferences(
    {
      channelId,
      version,
      stockSyncEnabled,
      autoPostEnabled,
      productTrackingEnabled,
      customerTrackingEnabled,
      transactionStartDate,
    }: WooCommercePreferencesDto,
    permissions: {
      canCreateItems: boolean;
      canCreateCustomers: boolean;
      canPost: boolean;
    },
  ) {
    const store = await this.channels.store(this.provider, channelId);
    checkVersion(store, version);
    if (!store?.credentials || store.status === 'disconnected')
      throw new ConflictException('Connect the store first.');
    if (store.stockSyncVersion === undefined)
      throw new ConflictException(
        'Apply the stock sync migration to this workspace first.',
      );
    const stockChanged = stockSyncEnabled !== (store.stockSyncVersion !== null);
    const posting = this.postingChange(
      store,
      autoPostEnabled,
      permissions.canPost,
    );
    const products = this.trackingChange(
      'product',
      store.productTrackingEnabled,
      productTrackingEnabled,
      permissions.canCreateItems,
    );
    const customers = this.trackingChange(
      'customer',
      store.customerTrackingEnabled,
      customerTrackingEnabled,
      permissions.canCreateCustomers,
    );
    const dateChanged =
      transactionStartDate !== undefined &&
      transactionStartDate !== store.transactionStartDate;
    if (!stockChanged && !posting && !products && !customers && !dateChanged)
      return store.id;
    if (dateChanged) {
      if (store.transactionStartDate === undefined)
        throw new ConflictException(
          'Apply the transaction start date migration to this workspace first.',
        );
      const { timezone } = await this.tenancy.getTenantMetadata();
      const today = moment.tz(timezone || 'UTC').format('YYYY-MM-DD');
      if (transactionStartDate < '1970-01-01' || transactionStartDate > today)
        throw new BadRequestException(
          'Choose a transaction start date between January 1, 1970 and today.',
        );
    }

    await this.channels.updateVersion(store, {
      ...posting,
      ...products,
      ...customers,
      ...(stockChanged && {
        stockSyncVersion: stockSyncEnabled ? version + 1 : null,
      }),
      ...(dateChanged && { transactionStartDate, syncCursor: null }),
    });
    if (store.status !== 'connected') return store.id;
    // Every settings version invalidates the revisions held by outstanding posting jobs.
    if (posting ? posting.autoPostBy : store.autoPostBy)
      await this.requestAutoPost(store.id);
    if (dateChanged) await this.requestSync(store.id);
    if (stockChanged && stockSyncEnabled)
      await this.syncQueue.enqueueStock(
        this.tenancy.getOrganizationId(),
        store.id,
      );
    return store.id;
  }

  /**
   * Applies the initial sync window and reports concurrent approvals of the same store.
   */
  private async insertStore(
    trx: Knex.Transaction,
    settings: Partial<SalesChannel>,
    timezone: string,
  ) {
    try {
      return await this.salesChannelModel()
        .query(trx)
        .insert({
          ...settings,
          storeUrlHash: storeUrlHash(settings.storeUrl),
          provider: this.provider,
          transactionStartDate: moment
            .tz(timezone || 'UTC')
            .subtract(1, 'day')
            .format('YYYY-MM-DD'),
        });
    } catch (error) {
      if (error instanceof UniqueViolationError)
        throw new ConflictException(
          'This store already exists. Reconnect the existing store.',
        );
      throw error;
    }
  }

  /**
   * Tests credentials and hooks before committing the connection and its accounting defaults together.
   */
  private async connect(
    body: AuthorizeWooCommerceDto & WooCommerceCredentials,
    ability: Ability,
  ) {
    const { storeUrl, name, current } = await this.connectionSettings(body);
    let channelId: number;
    await this.client.probe(storeUrl, body);
    const { route, webhooks } = await this.registerHooks(
      storeUrl,
      body,
      current,
    );
    try {
      const context = this.secrets.storeContext(
        this.tenancy.getOrganizationId(),
        storeUrl,
      );
      const settings: Partial<SalesChannel> = {
        name,
        storeUrl,
        credentials: this.secrets.encrypt({ ...body, webhooks }, context),
        webhookRoute: route,
        pendingWebhook: null,
        status: 'connected',
        version: body.version + 1,
      };
      const { baseCurrency, timezone } = await this.tenancy.getTenantMetadata();
      channelId = await this.salesChannelModel().transaction(
        /**
         * Preserve reviewed mappings on rotation and seed previously unmapped stores once.
         */
        async (trx) => {
          if (!current?.mappings) {
            // Keep request-scoped account commands out of the background sync worker.
            const defaults = await this.modules.resolve(
              WooCommerceDefaultMappings,
            );
            const initial = await defaults.create(trx, baseCurrency, ability);
            if (initial) settings.mappings = JSON.stringify(initial);
          }
          if (current) {
            await this.channels.updateVersion(current, settings, trx);
            return current.id;
          }
          const created = await this.insertStore(trx, settings, timezone);
          return created.id;
        },
      );
    } catch (error) {
      if (webhooks) {
        await this.hooks.remove(
          storeUrl,
          body,
          webhooks.deliveryUrl,
          Object.values(webhooks.ids),
        );
      }
      throw error;
    }
    await this.hooks.retire(current, body);
    await this.requestSync(channelId);
    return channelId;
  }

  /**
   * Invalidates routing and credentials before attempting remote cleanup.
   */
  async disconnect(store: SalesChannel) {
    await this.channels.updateVersion(store, {
      status: 'disconnected',
      credentials: null,
      ...(store.autoPostBy && { autoPostBy: null }),
      ...(store.productTrackingEnabled && {
        productTrackingEnabled: false,
        productTrackingBy: null,
      }),
      ...(store.customerTrackingEnabled && {
        customerTrackingEnabled: false,
        customerTrackingBy: null,
      }),
      ...(store.stockSyncVersion != null && { stockSyncVersion: null }),
      webhookRoute: null,
      pendingWebhook: null,
    });
    await this.hooks.retire(store);
  }

  /**
   * Keeps the user's manual accounting window distinct from automatic change detection.
   */
  scan(store: SalesChannel, body: ChannelPreviewDto) {
    return this.scanWindow(store, previewWindow(body), true);
  }

  /**
   * Combines newly discovered refunds with older details needed to reconcile each order.
   */
  private async refundsForOrders(
    store: SalesChannel,
    keys: WooCommerceCredentials,
    orders: WooOrder[],
    scanned: WooRefund[],
  ) {
    const parents = new Map<number, number>();
    const byOrder = new Map<number, WooRefund[]>();
    for (const order of orders) {
      byOrder.set(order.id, []);
      for (const summary of order.refunds) parents.set(summary.id, order.id);
    }

    /**
     * Refuse to attach a refund from another order to the current sale.
     */
    function add(refund: WooRefund) {
      const parent = parents.get(refund.id);
      if (
        !byOrder.has(refund.parent_id) ||
        (parent && parent !== refund.parent_id)
      )
        throw new BadGatewayException(
          'WooCommerce returned a refund for a different order.',
        );
      byOrder.get(refund.parent_id).push(refund);
      parents.delete(refund.id);
    }

    for (const refund of scanned) add(refund);
    if (parents.size) {
      const earlier = await this.client.refundsById(store.storeUrl, keys, [
        ...parents.keys(),
      ]);
      for (const refund of earlier) add(refund);
    }
    return byOrder;
  }

  /**
   * Re-read a notification's order or revalidate the sale and refund evidence before taking accounting locks.
   */
  async changedOrder(store: SalesChannel, orderId: string) {
    const keys = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    const { timezone } = await this.tenancy.getTenantMetadata();
    const order = await this.client.order(
      store.storeUrl,
      keys,
      orderId,
      !!store.customerTrackingEnabled,
    );
    const refunds = await this.refundsForOrders(store, keys, [order], []);
    return snapshotOrder(order, refunds.get(order.id), timezone || 'UTC');
  }

  /**
   * Scans both WooCommerce streams and fetches parents of refunds on older orders.
   */
  async scanWindow(
    store: SalesChannel,
    window: ReturnType<typeof previewWindow>,
    manual = false,
  ) {
    const { from, to } = window;
    const { timezone } = await this.tenancy.getTenantMetadata();
    const keys = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    const [orders, refunds] = await Promise.all([
      this.client.orders(
        store.storeUrl,
        keys,
        from,
        to,
        !!store.customerTrackingEnabled,
      ),
      this.client.refunds(store.storeUrl, keys, from, to),
    ]);
    const missing = new Set<number>();
    for (const refund of refunds) missing.add(refund.parent_id);
    for (const order of orders) missing.delete(order.id);
    if (missing.size > 20)
      throw new WooCommerceScanLimit(
        'Too many earlier orders have refunds. Select a shorter date range.',
      );
    for (const id of missing)
      orders.push(
        await this.client.order(
          store.storeUrl,
          keys,
          String(id),
          !!store.customerTrackingEnabled,
        ),
      );
    const byOrder = await this.refundsForOrders(store, keys, orders, refunds);
    return orders.map(
      /**
       * Preserve refund evidence even if the parent order reports an older state.
       */
      (order) =>
        snapshotOrder(
          order,
          byOrder.get(order.id),
          timezone || 'UTC',
          manual ? window : undefined,
        ),
    );
  }

  /**
   * Loads current catalog details once per unlinked product, retaining the order as a fallback.
   */
  async products(store: SalesChannel, orders: WooOrderSnapshot[]) {
    const ids = new Set<number>();
    for (const order of orders) {
      for (const line of order[wooProductLines]) {
        if (line.product_id) ids.add(line.variation_id || line.product_id);
      }
    }
    if (!ids.size) return [];
    const linked = await this.salesChannelProductModel()
      .query()
      .select('productId')
      .where({ channelId: store.id })
      .whereIn('productId', [...ids].map(String));
    for (const link of linked) ids.delete(Number(link.productId));
    if (!ids.size) return [];

    const credentials = this.secrets.decryptStore(
      store,
      this.tenancy.getOrganizationId(),
    );
    let catalog = new Map<number, WooProduct>();
    try {
      catalog = await this.client.productsById(store.storeUrl, credentials, [
        ...ids,
      ]);
    } catch (error) {
      if (
        !(
          error instanceof BadRequestException ||
          error instanceof BadGatewayException
        )
      )
        throw error;
      this.logger.warn(
        'WooCommerce catalog unavailable. Saving product details from order lines.',
      );
    }
    const products: ChannelProduct[] = [];
    for (const order of orders) {
      for (const line of order[wooProductLines]) {
        const id = line.variation_id || line.product_id;
        if (!line.product_id || !ids.has(id)) continue;
        products.push(orderProduct(order.orderId, line, catalog.get(id)));
      }
    }
    return products;
  }
}
