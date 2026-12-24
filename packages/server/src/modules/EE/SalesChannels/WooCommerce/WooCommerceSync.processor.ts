import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DelayedError, type Job } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { Features } from '@/common/types/Features';
import { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { runChannelSync } from '@/modules/SalesChannels/ChannelSync';
import { SETTINGS_PROVIDER } from '@/modules/Settings/Settings.types';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { WooCommerceSyncService } from './WooCommerceSync.service';
import { WooCommerceStockService } from './WooCommerceStock.service';
import {
  SCAN_JOB,
  STOCK_JOB,
  SYNC_JOB,
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
  runSyncWorker,
  type WooCommerceSyncJob,
} from './WooCommerceSyncQueue.service';

const batchSize = 200;

@Processor(WOOCOMMERCE_SYNC_QUEUE, { autorun: runSyncWorker, concurrency: 4 })
export class WooCommerceSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(WooCommerceSyncProcessor.name);

  /** Resolves each job against the current installation, organization and connector state. */
  constructor(
    @Inject(TenantModel.name) private readonly tenants: typeof TenantModel,
    private readonly license: EnterpriseLicenseService,
    private readonly connections: TenantConnectionFactory,
    private readonly cls: ClsService,
    private readonly features: FeaturesManager,
    private readonly queue: WooCommerceSyncQueue,
    private readonly syncService: WooCommerceSyncService,
    private readonly stock: WooCommerceStockService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    super();
  }

  /** Sends safe failures to BullMQ so a retry never stores a database query or provider response. */
  async process(job: Job<WooCommerceSyncJob>): Promise<void> {
    try {
      if (!this.license.hasAccess()) return;
      if (job.name === SCAN_JOB) await this.scan();
      if (job.name === SYNC_JOB || job.name === STOCK_JOB) {
        const more = await this.syncTenant(job);
        if (more) {
          // Yield between batches without releasing the workspace's unique job ID.
          await job.moveToDelayed(Date.now() + 1000, job.token);
          throw new DelayedError();
        }
      }
    } catch (error) {
      if (error instanceof DelayedError) throw error;
      const message =
        job.name === SCAN_JOB
          ? 'WooCommerce workspace scan failed.'
          : job.name === STOCK_JOB
            ? 'WooCommerce stock sync failed.'
            : 'WooCommerce order sync failed.';
      if (job.attemptsMade + 1 >= (job.opts?.attempts ?? 1))
        this.logger.warn(message);
      throw new Error(message);
    }
  }

  /** Pages through initialized workspaces and gives each active tenant an independent retry budget. */
  private async scan(): Promise<void> {
    let cursor = 0;
    while (true) {
      const tenants = await this.tenants
        .query()
        .select('id', 'organizationId', 'isInactive', 'isDeleting')
        .whereNotNull('initializedAt')
        .whereNotNull('seededAt')
        .where('id', '>', cursor)
        .orderBy('id')
        .limit(batchSize);
      for (const tenant of tenants) {
        if (tenant.isActive)
          await this.queue.enqueueTenant(tenant.organizationId);
      }
      if (tenants.length < batchSize) return;
      cursor = tenants[tenants.length - 1].id;
    }
  }

  /** Binds settings and sync operations to one job-local database without retaining an idle pool for every workspace. */
  private async syncTenant(job: Job<WooCommerceSyncJob>) {
    const { organizationId, change } = job.data;
    const tenant = await this.tenants.query().findOne({ organizationId });
    if (!tenant?.isActive || !tenant.isReady) return;

    return this.cls.runWith(
      {},
      /** Start without a browser user and release the tenant connection on all exit paths. */
      async () => {
        this.cls.set('organizationId', organizationId);
        this.cls.set('tenantId', tenant.id);
        const db = this.connections.createTenantKnex(organizationId);
        try {
          this.cls.setProxy(
            TENANCY_DB_CONNECTION,
            /** Return only the pool owned by this job. */
            () => db,
          );
          await this.cls.resolveProxyProviders([SETTINGS_PROVIDER]);
          if (await this.features.accessible(Features.WOOCOMMERCE)) {
            const stock = job.name === STOCK_JOB;
            return await runChannelSync(
              this.eventEmitter,
              {
                provider: 'woocommerce',
                source: change ? 'webhook' : 'worker',
                syncType: stock ? 'stock' : 'orders',
                finalAttempt: job.attemptsMade + 1 >= (job.opts?.attempts ?? 1),
              },
              /** Let the current workspace own both the sync and its final analytics event. */
              () => (stock ? this.stock.sync() : this.syncService.sync(change)),
            );
          }
        } finally {
          await db.destroy();
        }
      },
    );
  }
}
