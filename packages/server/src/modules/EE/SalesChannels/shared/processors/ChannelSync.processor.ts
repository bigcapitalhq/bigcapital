import { Inject, Injectable, Logger } from '@nestjs/common';
import { DelayedError, type Job } from 'bullmq';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { runChannelSync } from '@/modules/SalesChannels/ChannelSync';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { ChannelJobContext } from './ChannelJobContext.service';
import { ChannelSyncService } from '../sync/ChannelSync.service';
import {
  DISPATCH_JOB,
  SCAN_JOB,
  STOCK_JOB,
  SYNC_JOB,
  type ChannelSyncQueue,
  type ChannelSyncJob,
} from '../queues/ChannelSyncQueue.service';

const batchSize = 200;

@Injectable()
export class ChannelSyncProcessor {
  private readonly logger = new Logger(ChannelSyncProcessor.name);

  /**
   * Resolves each job against the current installation, organization and connector state.
   */
  constructor(
    @Inject(TenantModel.name) private readonly tenants: typeof TenantModel,
    private readonly license: EnterpriseLicenseService,
    private readonly context: ChannelJobContext,
    private readonly syncService: ChannelSyncService,
  ) {}

  /**
   * Sends safe failures to BullMQ so a retry never stores a database query or provider response.
   */
  async process(
    queue: ChannelSyncQueue,
    job: Job<ChannelSyncJob>,
  ): Promise<void> {
    try {
      if (job.name === SCAN_JOB && this.license.hasAccess())
        await this.scan(queue);
      if (
        job.name === DISPATCH_JOB ||
        job.name === SYNC_JOB ||
        job.name === STOCK_JOB
      ) {
        const more = await this.syncTenant(queue, job);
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
          ? `${queue.providerName} workspace scan failed.`
          : job.name === STOCK_JOB
            ? `${queue.providerName} stock sync failed.`
            : `${queue.providerName} order sync failed.`;
      if (job.attemptsMade + 1 >= (job.opts?.attempts ?? 1))
        this.logger.warn(message);
      throw new Error(message);
    }
  }

  /**
   * Pages through initialized workspaces and gives each active tenant an independent retry budget.
   */
  private async scan(queue: ChannelSyncQueue): Promise<void> {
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
        if (tenant.isActive) await queue.enqueueTenant(tenant.organizationId);
      }
      if (tenants.length < batchSize) return;
      cursor = tenants[tenants.length - 1].id;
    }
  }

  /**
   * Dispatch order and stock work only inside the job's authorized workspace.
   */
  private async syncTenant(queue: ChannelSyncQueue, job: Job<ChannelSyncJob>) {
    const { organizationId, channelId, change } = job.data;
    return this.context.run(
      queue.provider,
      organizationId,
      /**
       * Resolve the active store before running a sync.
       */
      async (connector) => {
        if (job.name === DISPATCH_JOB) {
          await this.syncService.dispatch(connector, queue);
          return;
        }
        // Never guess the destination of an old queued notification.
        if (!channelId) return;
        const stock = job.name === STOCK_JOB;
        if (stock && (!connector.capabilities.stockSync || !connector.stock))
          return;
        if (!stock && change && !connector.capabilities.webhooks) return;
        return runChannelSync(
          connector.analytics,
          {
            source: !stock && change ? 'webhook' : 'worker',
            syncType: stock ? 'stock' : 'orders',
          },
          /** Keep both syncs and terminal events inside the verified workspace context. */
          () =>
            stock
              ? connector.stock.sync(channelId)
              : this.syncService.sync(connector, channelId, change),
          job.attemptsMade + 1 >= (job.opts?.attempts ?? 1),
        );
      },
    );
  }
}
