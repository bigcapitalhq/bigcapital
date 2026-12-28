import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { RedisService } from '@liaoliaots/nestjs-redis';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { WooCommerceAuthorizationService } from './WooCommerceAuthorization.service';
import { WooCommerceClient } from './WooCommerce.client';
import { WooCommerceCredentialsService } from './WooCommerceCredentials.service';
import { WooCommerceSyncQueue } from './WooCommerceSyncQueue.service';
import type {
  WooCommerceCredentials,
  WooCommerceWebhooks,
} from './WooCommerce.types';

/**
 * Keeps the opaque delivery route out of Redis keys during setup.
 */
function pingKey(route: string) {
  return (
    'sales-channels:woocommerce:ping:' +
    createHash('sha256').update(route).digest('hex')
  );
}

@Injectable()
export class WooCommerceWebhooksService {
  private readonly logger = new Logger(WooCommerceWebhooksService.name);

  /**
   * Uses shared setup state so a different API replica can acknowledge WooCommerce's ping.
   */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly features: FeaturesManager,
    private readonly redis: RedisService,
    private readonly client: WooCommerceClient,
    private readonly secrets: WooCommerceCredentialsService,
    private readonly authorization: WooCommerceAuthorizationService,
    private readonly syncQueue: WooCommerceSyncQueue,
  ) {}

  /**
   * Creates both subscriptions, requiring a successful round trip before activating the connection.
   */
  async register(storeUrl: string, credentials: WooCommerceCredentials) {
    const route = this.secrets.webhookRoute(this.tenancy.getOrganizationId());
    const deliveryUrl = this.authorization.webhookUrl() + '/' + route;
    const secret = randomBytes(32).toString('hex');
    const redis = this.redis.getOrThrow();
    const key = pingKey(route);
    const created: number[] = [];

    /**
     * Checks the synchronous setup ping because WooCommerce can return 201 even if it failed.
     */
    const subscribe = async (topic: keyof WooCommerceWebhooks['ids']) => {
      await redis.set(key, 'pending', 'EX', 60);
      const id = await this.client.createWebhook(
        storeUrl,
        credentials,
        topic,
        deliveryUrl,
        secret,
      );
      created.push(id);
      if ((await redis.get(key)) !== String(id)) {
        throw new BadGatewayException(
          'WooCommerce could not verify webhook delivery. Check the public HTTPS webhook URL and reconnect.',
        );
      }
      return id;
    };

    try {
      const ids = {
        'order.created': await subscribe('order.created'),
        'order.updated': await subscribe('order.updated'),
      };
      await redis.del(key);
      return { route, webhooks: { deliveryUrl, secret, ids } };
    } catch (error) {
      await this.remove(storeUrl, credentials, deliveryUrl, created);
      throw error;
    }
  }

  /**
   * Retires only this installation's subscriptions, even when the original key was revoked.
   */
  async retire(store?: SalesChannel, replacement?: WooCommerceCredentials) {
    if (!store?.webhookRoute || !store.credentials) return;
    try {
      const credentials = this.secrets.decryptStore(
        store,
        this.tenancy.getOrganizationId(),
      );
      if (!credentials.webhooks) return;
      const { deliveryUrl, ids } = credentials.webhooks;
      await this.remove(
        store.storeUrl,
        replacement ?? credentials,
        deliveryUrl,
        Object.values(ids),
      );
    } catch {
      this.logger.warn(
        'Could not read previous WooCommerce webhook settings. Remove unused Bigcapital webhooks in WooCommerce.',
      );
    }
  }

  /**
   * Keeps a local disconnect or rollback effective even if the store becomes unreachable.
   */
  async remove(
    storeUrl: string,
    credentials: WooCommerceCredentials,
    deliveryUrl: string,
    ids: number[],
  ) {
    await Promise.all(
      ids.map(
        /**
         * Recheck each destination before deleting a remote subscription.
         */
        async (id) => {
          try {
            await this.client.deleteWebhook(
              storeUrl,
              credentials,
              id,
              deliveryUrl,
            );
          } catch {
            this.logger.warn(
              'Could not remove a Bigcapital order webhook. Check unused webhooks in WooCommerce.',
            );
          }
        },
      ),
    );
  }

  /**
   * Accepts an unsigned reachability check only as a short-lived setup acknowledgement.
   */
  async ping(route: string, id: string) {
    if (!this.secrets.webhookOrganization(route))
      throw new ForbiddenException();
    await this.redis.getOrThrow().set(pingKey(route), id, 'EX', 60, 'XX');
  }

  /**
   * Verifies the original order bytes before retaining only the order ID and a delivery fingerprint.
   */
  private verifyOrder(raw: Buffer, secret: string, signature: string) {
    const expected = createHmac('sha256', secret).update(raw).digest('base64');
    const actual = Buffer.from(signature);
    if (
      actual.length !== expected.length ||
      !timingSafeEqual(actual, Buffer.from(expected))
    ) {
      throw new ForbiddenException();
    }
    try {
      const order = JSON.parse(raw.toString('utf8'));
      if (Number.isSafeInteger(order?.id) && order.id > 0) {
        return {
          orderId: String(order.id),
          marker: createHash('sha256').update(expected).digest('hex'),
        };
      }
    } catch {
      // Never include order fields or JSON parsing details in a public error.
    }
    throw new BadRequestException('Invalid WooCommerce order notification.');
  }

  /**
   * Resolves the workspace from the authenticated route and ignores incoming tenant headers.
   */
  async receive(
    route: string,
    raw: Buffer,
    signature: string,
    topic: string,
    id: string,
  ) {
    const organizationId = this.secrets.webhookOrganization(route);
    if (
      !organizationId ||
      !raw?.length ||
      !signature ||
      (topic !== 'order.created' && topic !== 'order.updated')
    )
      throw new ForbiddenException();
    const context = { ...this.cls.get(), organizationId, userId: undefined };
    return this.cls.runWith(
      context,
      /**
       * Verify the tenant, current subscription and original bytes before touching notification state.
       */
      async () => {
        const tenant = await this.tenancy.getTenant();
        if (!tenant?.isActive || !tenant.isReady)
          throw new ForbiddenException();
        const db = this.tenantDb();
        const binding = { provider: 'woocommerce', webhookRoute: route };
        const store = await SalesChannel.query(db).findOne(binding);
        if (!store?.credentials || store.webhookRoute !== route)
          throw new ForbiddenException();
        const { webhooks } = this.secrets.decryptStore(store, organizationId);
        if (!webhooks || String(webhooks.ids[topic]) !== id)
          throw new ForbiddenException();
        const change = this.verifyOrder(raw, webhooks.secret, signature);
        if (
          store.status !== 'connected' ||
          !(await this.features.accessible(Features.WOOCOMMERCE))
        )
          return;
        // Coalesce repeat deliveries without storing the order payload or changing the accounting revision.
        const connected = await SalesChannel.query(db)
          .where({ ...binding, id: store.id, status: 'connected' })
          .patch({ pendingWebhook: change.marker });
        if (connected)
          await this.syncQueue.enqueueStore(organizationId, store.id, change);
      },
    );
  }
}
