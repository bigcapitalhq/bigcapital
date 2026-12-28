import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import type { SalesChannelProvider } from '@/modules/SalesChannels/ChannelIdentifiers';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { ChannelConnectorRegistry } from '../../ChannelConnectorRegistry';

@Injectable()
export class ChannelJobContext {
  /**
   * Share the same installation and tenant access checks across all connector queues.
   */
  constructor(
    @Inject(TenantModel.name) private readonly tenants: typeof TenantModel,
    private readonly license: EnterpriseLicenseService,
    private readonly connections: TenantConnectionFactory,
    private readonly cls: ClsService,
    private readonly features: FeaturesManager,
    private readonly registry: ChannelConnectorRegistry,
  ) {}

  /**
   * Bind settings and worker operations to one job-local database without retaining an idle pool for every workspace.
   */
  async run<T>(
    provider: SalesChannelProvider,
    organizationId: string,
    execute: (connector: ChannelConnector) => Promise<T>,
  ): Promise<T | undefined> {
    if (!organizationId || !this.license.hasAccess()) return;
    // Existing queue payloads carry no provider. Only the queue binding identifies the connector.
    const { connector, feature } = this.registry.require(provider);
    const tenant = await this.tenants.query().findOne({ organizationId });
    if (!tenant?.isActive || !tenant.isReady) return;

    return this.cls.runWith(
      {},
      /**
       * Start without a browser user and release the tenant connection on all exit paths.
       */
      async () => {
        this.cls.set('organizationId', organizationId);
        this.cls.set('tenantId', tenant.id);
        // Posting jobs can assume an authorized member while the workspace owns the activity.
        this.cls.set('systemActorTenantId', tenant.id);
        const db = this.connections.createTenantKnex(organizationId);
        try {
          this.cls.setProxy(
            TENANCY_DB_CONNECTION,
            /**
             * Return only the pool owned by this job.
             */
            () => db,
          );
          // Resolve settings and model proxies after installing the job's tenant connection.
          await this.cls.resolveProxyProviders();
          if (await this.features.accessible(feature)) {
            return await execute(connector);
          }
        } finally {
          await db.destroy();
        }
      },
    );
  }
}
