import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { DelayedError, type Job } from 'bullmq';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { WooCommerceJobContext } from '../services/WooCommerceJobContext.service';
import { WooCommerceSyncService } from '../services/WooCommerceSync.service';
import { WooCommerceStockService } from '../services/WooCommerceStock.service';
import {
  DISPATCH_JOB,
  SCAN_JOB,
  STOCK_JOB,
  SYNC_JOB,
  WOOCOMMERCE_SYNC_QUEUE,
  WooCommerceSyncQueue,
  runSyncWorker,
  type WooCommerceSyncJob,
} from '../queues/WooCommerceSyncQueue.service';

const batchSize = 200;

@Processor(WOOCOMMERCE_SYNC_QUEUE, { autorun: runSyncWorker, concurrency: 4 })
export class WooCommerceSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(WooCommerceSyncProcessor.name);

  /**
   * Resolves each job against the current installation, organization and connector state.
   */
  constructor(
    @Inject(TenantModel.name) private readonly tenants: typeof TenantModel,
    private readonly license: EnterpriseLicenseService,
    private readonly context: WooCommerceJobContext,
    private readonly queue: WooCommerceSyncQueue,
    private readonly syncService: WooCommerceSyncService,
    private readonly stock: WooCommerceStockService,
  ) {
    super();
  }

  /**
   * Sends safe failures to BullMQ so a retry never stores a database query or provider response.
   */
  async process(job: Job<WooCommerceSyncJob>): Promise<void> {
    try {
      if (job.name === SCAN_JOB && this.license.hasAccess()) await this.scan();
      if (
        job.name === DISPATCH_JOB ||
        job.name === SYNC_JOB ||
        job.name === STOCK_JOB
      ) {
        const more = await this.syncTenant(job);
        if (more) {
          // Yield between batches without releasing the connection's unique job ID.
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

  /**
   * Pages through initialized workspaces and gives each active tenant an independent retry budget.
   */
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

  /**
   * Dispatch order and stock work only inside the job's authorized workspace.
   */
  private async syncTenant(job: Job<WooCommerceSyncJob>) {
    const { organizationId, channelId, change } = job.data;
    return this.context.run(
      organizationId,
      /**
       * Resolve the active store before running a sync.
       */
      async () => {
        if (job.name === DISPATCH_JOB) {
          await this.syncService.dispatch();
          return;
        }
        // Never guess the destination of an old queued notification.
        if (!channelId) return;
        if (job.name === STOCK_JOB) return this.stock.sync(channelId);
        return this.syncService.sync(channelId, change);
      },
    );
  }
}
