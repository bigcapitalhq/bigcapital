import type { Ability } from '@casl/ability';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import type {
  ChannelAutoPostSelection,
  ChannelConnector,
} from '@/modules/SalesChannels/ChannelConnector';
import type { ChannelCapabilities } from '@/modules/SalesChannels/ChannelCapabilities';
import type { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { fingerprint } from '@/modules/SalesChannels/ChannelOrderPreview';
import { ChannelConnectionService } from '../shared/connections/ChannelConnection.service';
import { ChannelConnectionValidator } from '../shared/connections/ChannelConnectionValidator';
import {
  ChannelPreferencesService,
  type ChannelPreferencePermissions,
} from '../shared/preferences/ChannelPreferences.service';
import { WooCommerceClient } from './client/WooCommerce.client';
import {
  AuthorizeWooCommerceDto,
  FinishWooCommerceDto,
  WooCommercePreferencesDto,
} from './dtos/WooCommerce.dto';
import { WooCommerceOrderSource } from './orders/WooCommerceOrderSource';
import { WooCommerceProductSource } from './orders/WooCommerceProductSource';
import { WooCommerceAutoPostQueue } from './queues/WooCommerceAutoPostQueue.service';
import { WooCommerceSyncQueue } from './queues/WooCommerceSyncQueue.service';
import { WooCommerceAnalyticsService } from './services/WooCommerceAnalytics.service';
import { WooCommerceAuthorizationService } from './services/WooCommerceAuthorization.service';
import { WooCommerceCredentialsService } from './services/WooCommerceCredentials.service';
import { WooCommerceStockService } from './services/WooCommerceStock.service';
import { WooCommerceWebhooksService } from './services/WooCommerceWebhooks.service';
import type { WooCommerceCredentials } from './types/WooCommerce.types';
import {
  wooCommerceDefaultNames,
  wooCommerceProvider,
  wooCommerceRules,
} from './WooCommerceRules';

@Injectable()
export class WooCommerceConnector implements ChannelConnector {
  readonly provider = wooCommerceProvider.id;
  readonly rules = wooCommerceRules;
  readonly capabilities: ChannelCapabilities = {
    webhooks: true,
    refunds: true,
    automaticPosting: true,
    productTracking: true,
    customerTracking: true,
    stockSync: true,
  };
  private readonly logger = new Logger(WooCommerceConnector.name);

  /**
   * Binds credentials and pending approvals to the administrative session.
   */
  constructor(
    readonly orders: WooCommerceOrderSource,
    readonly products: WooCommerceProductSource,
    readonly stock: WooCommerceStockService,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly authorization: WooCommerceAuthorizationService,
    private readonly connections: ChannelConnectionService,
    private readonly validator: ChannelConnectionValidator,
    private readonly preferences: ChannelPreferencesService,
    private readonly hooks: WooCommerceWebhooksService,
    private readonly syncQueue: WooCommerceSyncQueue,
    private readonly autoPostQueue: WooCommerceAutoPostQueue,
    readonly analytics: WooCommerceAnalyticsService,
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
    return this.connect(store, credentials, ability);
  }

  /** Apply WooCommerce URL rules before the shared store and version checks. */
  private connectionSettings(body: AuthorizeWooCommerceDto) {
    return this.validator.validate(this.provider, {
      ...body,
      storeUrl: this.client.canonicalStoreUrl(body.storeUrl),
    });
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

  /** Enqueue stock publication for the current organization or a committed inventory change. */
  async requestStockSync(
    channelId: number,
    organizationId = this.tenancy.getOrganizationId(),
  ) {
    await this.syncQueue.enqueueStock(organizationId, channelId);
  }

  /** Apply the shared consent and scheduling rules to this WooCommerce connection. */
  savePreferences(
    body: WooCommercePreferencesDto,
    permissions: ChannelPreferencePermissions,
  ) {
    return this.preferences.savePreferences(this, body, permissions);
  }

  /**
   * Tests credentials and hooks before committing the connection and its accounting defaults together.
   */
  private async connect(
    body: AuthorizeWooCommerceDto,
    credentials: WooCommerceCredentials,
    ability: Ability,
  ) {
    const connection = await this.connectionSettings(body);
    const { storeUrl, current } = connection;
    let channelId: number;
    await this.client.probe(storeUrl, credentials);
    const { route, webhooks } = await this.registerHooks(
      storeUrl,
      credentials,
      current,
    );
    try {
      const context = this.secrets.storeContext(
        this.tenancy.getOrganizationId(),
        storeUrl,
      );
      channelId = await this.connections.connect(
        connection,
        {
          encryptedCredentials: this.secrets.encrypt(
            { ...credentials, webhooks },
            context,
          ),
          webhookRoute: route,
          defaultNames: wooCommerceDefaultNames,
        },
        ability,
      );
    } catch (error) {
      if (webhooks) {
        await this.hooks.remove(
          storeUrl,
          credentials,
          webhooks.deliveryUrl,
          Object.values(webhooks.ids),
        );
      }
      throw error;
    }
    // Rotating keys on a connected store isn't a new connection.
    if (current?.status !== 'connected') this.analytics.connected(!!current);
    await this.hooks.retire(current, credentials);
    await this.requestSync(channelId);
    return channelId;
  }

  /**
   * Invalidates routing and credentials before attempting remote cleanup.
   */
  async disconnect(store: SalesChannel) {
    await this.connections.disconnect(this.provider, store);
    await this.hooks.retire(store);
  }
}
