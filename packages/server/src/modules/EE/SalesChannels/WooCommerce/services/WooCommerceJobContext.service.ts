import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import type { ChannelConnector } from '@/modules/SalesChannels/ChannelConnector';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { ChannelConnectorRegistry } from '../../ChannelConnectorRegistry';
import { wooCommerceProvider } from '../WooCommerceRules';

@Injectable()
export class WooCommerceJobContext {
  /**
   * Share the same installation and tenant access checks across both WooCommerce queues.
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
    organizationId: string,
    execute: (connector: ChannelConnector) => Promise<T>,
  ): Promise<T | undefined> {
    if (!organizationId || !this.license.hasAccess()) return;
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
          // Existing queue payloads carry no provider and always belong to WooCommerce.
          const { connector, feature } = this.registry.require(
            wooCommerceProvider.id,
          );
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
