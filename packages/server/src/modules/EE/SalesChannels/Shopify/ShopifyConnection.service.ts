import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import { UniqueViolationError } from 'objection';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { ChannelCredentialVault } from '@/modules/SalesChannels/ChannelCredentialVault';
import { SalesChannel } from '@/modules/SalesChannels/models/SalesChannel';
import type { ConnectShopifyDto } from './Shopify.dto';
import { ShopifyInstallation } from './ShopifyInstallation';
import {
  ShopifyApi,
  type ShopifySession,
  type ShopifyGrant,
} from './ShopifyApi';
import { ShopifyPairingService } from './ShopifyPairing.service';

/** Requires a fresh user decision on any conflicting channel configuration. */
function changed() {
  return new ConflictException(
    'The Shopify connection changed. Refresh Sales Channels and try again.',
  );
}

/** Binds each credential envelope to one app, workspace, shop and installation generation. */
function context(
  app: string,
  organization: string,
  shopId: string,
  generation: string,
) {
  return JSON.stringify(['shopify', app, organization, shopId, generation]);
}

@Injectable()
export class ShopifyConnectionService {
  /** Coordinates the system ownership index and tenant credential envelope. */
  constructor(
    @Inject(TENANCY_DB_CONNECTION) private readonly tenantDb: () => Knex,
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,
    private readonly config: ConfigService,
    private readonly vault: ChannelCredentialVault,
    private readonly api: ShopifyApi,
    private readonly pairing: ShopifyPairingService,
  ) {}

  /** Allows setup only after both app and encryption credentials are configured. */
  isConfigured() {
    return this.api.isConfigured() && this.vault.isConfigured();
  }

  /** Sends merchants only to a configured Shopify-owned app listing. */
  installationUrl() {
    const url = this.config.get<string>('SHOPIFY_LISTING_URL');
    return this.isConfigured() &&
      url &&
      /^https:\/\/apps\.shopify\.com\/[a-z0-9-]+\/?$/.test(url)
      ? url
      : undefined;
  }

  /** Keeps accounting writes opt-in while development-store previews are validated. */
  postingEnabled() {
    return (
      this.isConfigured() &&
      this.config.get<string>('SHOPIFY_POSTING_ENABLED') === 'true'
    );
  }

  /** Identifies the authorized Bigcapital administrator on every pairing transition. */
  private principal(version: number) {
    if (!this.isConfigured())
      throw new ServiceUnavailableException(
        'Configure Shopify and the sales channel encryption key.',
      );
    const userId = this.cls.get<number>('userId');
    if (!userId) throw new ForbiddenException();
    return { organization: this.tenancy.getOrganizationId(), userId, version };
  }

  /** Pins the pairing to the original shop even after disconnection. */
  async start(version: number) {
    const principal = this.principal(version);
    const tenant = await this.tenancy.getTenant(true);
    const store = await SalesChannel.query(this.tenantDb()).findOne({
      provider: 'shopify',
    });
    if ((store?.version ?? 0) !== version || !tenant?.isActive) throw changed();
    if (store && store.status !== 'disconnected')
      throw new ConflictException(
        'Disconnect Shopify before approving a new connection.',
      );
    return this.pairing.start({
      ...principal,
      tenantId: tenant.id,
      workspace: tenant.metadata.name,
      previousShopId: store?.externalShopId,
    });
  }

  /** Returns only the verified hostname for the final confirmation in Bigcapital. */
  async check({ code, version }: ConnectShopifyDto) {
    const { shop } = await this.pairing.approved(code, this.principal(version));
    return { shop };
  }

  /** Publishes a verified grant only to the paired organization and original store. */
  async connect({ code, version }: ConnectShopifyDto) {
    const principal = this.principal(version);
    const { tenantId, shop, shopId, generation, grant, consume } =
      await this.pairing.approved(code, principal);
    const tenant = await this.tenancy.getTenant();
    if (!tenant?.isActive || tenant.id !== tenantId) throw changed();
    // Keep a valid approval retryable if Shopify cannot complete this final read.
    if (
      (await this.api.probe({ shop, accessToken: grant.accessToken })) !==
      shopId
    )
      throw changed();
    await consume();
    try {
      const credentials = this.vault.seal(
        grant,
        context(
          this.api.clientId(),
          principal.organization,
          shopId,
          generation,
        ),
      );
      await ShopifyInstallation.transaction(
        /** Hold ownership stable while updating the tenant in the same lock order as removal. */
        async (systemTrx) => {
          const existing = await ShopifyInstallation.query(systemTrx)
            .findOne({ shopId })
            .forUpdate();
          if (existing) throw changed();
          const installation = {
            tenantId,
            shopId,
            generation,
            connectedAtMs: Date.now(),
          };
          await ShopifyInstallation.query(systemTrx).insert(installation);
          await this.tenantDb().transaction(
            /** Recheck settings after the remote read and before replacing any credentials. */
            async (trx) => {
              const current = await SalesChannel.query(trx)
                .findOne({ provider: 'shopify' })
                .forUpdate();
              if (
                (current?.version ?? 0) !== version ||
                (current &&
                  (current.status !== 'disconnected' ||
                    current.externalShopId !== shopId))
              )
                throw changed();
              const settings = {
                provider: 'shopify' as const,
                name: shop,
                storeUrl: 'https://' + shop,
                externalShopId: shopId,
                status: 'connected' as const,
                version: version + 1,
                credentials,
              };
              if (current)
                await SalesChannel.query(trx)
                  .patch(settings)
                  .where({ id: current.id });
              else await SalesChannel.query(trx).insert(settings);
            },
          );
        },
      );
    } catch (error) {
      if (error instanceof UniqueViolationError) throw changed();
      throw error;
    } finally {
      await this.pairing.release(shopId, generation);
    }
  }

  /** Serializes rotating refresh tokens without holding tenant posting locks during remote calls. */
  async session(
    store: Pick<SalesChannel, 'id' | 'version' | 'storeUrl'>,
  ): Promise<ShopifySession> {
    const tenant = await this.tenancy.getTenant();
    if (!tenant?.isActive) throw changed();
    return ShopifyInstallation.transaction(
      /** Grant access only when the registry and the tenant still agree on this generation. */
      async (systemTrx) => {
        const binding = await ShopifyInstallation.query(systemTrx)
          .findOne({ tenantId: tenant.id })
          .forUpdate();
        const db = this.tenantDb();
        const current = await SalesChannel.query(db).findOne({
          id: store.id,
          provider: 'shopify',
          version: store.version,
          status: 'connected',
        });
        if (
          !binding ||
          !current?.credentials ||
          current.externalShopId !== binding.shopId ||
          current.storeUrl !== store.storeUrl
        )
          throw changed();
        const shop = current.storeUrl.slice(8);
        const scope = context(
          this.api.clientId(),
          tenant.organizationId,
          binding.shopId,
          binding.generation,
        );
        let grant = this.vault.open(current.credentials, scope) as ShopifyGrant;
        if (grant.expiresAt <= Date.now() + 60000) {
          if (grant.refreshExpiresAt <= Date.now())
            throw new ForbiddenException(
              'Shopify authorization expired. Reconnect the store.',
            );
          grant = await this.api.refresh(shop, grant.refreshToken);
          const updated = await SalesChannel.query(db)
            .patch({ credentials: this.vault.seal(grant, scope) })
            .where({
              id: store.id,
              externalShopId: binding.shopId,
              credentials: current.credentials,
            })
            .whereNot('status', 'disconnected');
          if (!updated) throw changed();
        }
        return { shop, shopId: binding.shopId, accessToken: grant.accessToken };
      },
    );
  }

  /** Removes the credential and releases ownership without erasing the posting register. */
  async disconnect(version: number) {
    const tenant = await this.tenancy.getTenant();
    await this.remove(tenant.id, { version });
  }

  /** Invalidates only the same installation when processing a delayed uninstall delivery. */
  async remove(
    tenantId: number,
    expected: { version: number } | { generation: string },
  ) {
    await ShopifyInstallation.transaction(
      /** Lock the system record before touching the matching tenant connection. */
      async (systemTrx) => {
        const installation = await ShopifyInstallation.query(systemTrx)
          .findOne({ tenantId })
          .forUpdate();
        if (
          'generation' in expected &&
          installation?.generation !== expected.generation
        )
          return;
        await this.tenantDb().transaction(
          /** Clear secrets and invalidate outstanding previews without changing the store identity. */
          async (trx) => {
            const current = await SalesChannel.query(trx)
              .findOne({ provider: 'shopify' })
              .forUpdate();
            if (
              !current ||
              (installation &&
                current.externalShopId !== installation.shopId) ||
              ('version' in expected && expected.version !== current.version)
            )
              throw changed();
            await SalesChannel.query(trx)
              .patch({
                credentials: null,
                status: 'disconnected',
                version: current.version + 1,
              })
              .where({ id: current.id });
          },
        );
        if (installation)
          await ShopifyInstallation.query(systemTrx).deleteById(
            installation.id,
          );
      },
    );
  }
}
