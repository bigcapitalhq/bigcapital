import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { TenantConnectionFactory } from '../Analytics/services/TenantConnectionFactory';
import { TenantModel } from '../System/models/TenantModel';
import {
  IDEMPOTENCY_EXPIRATION_CUTOFF_SQL,
  IDEMPOTENT_REQUESTS_TABLE,
} from './Idempotency.constants';

export const IDEMPOTENCY_CLEANUP_QUEUE = 'idempotency-cleanup';
const CLEANUP_SCHEDULE = '*/15 * * * *';
const DELETE_BATCH_SIZE = 1000;

@Processor(IDEMPOTENCY_CLEANUP_QUEUE)
export class IdempotencyCleanupProcessor
  extends WorkerHost
  implements OnApplicationBootstrap
{
  private readonly logger = new Logger(IdempotencyCleanupProcessor.name);

  constructor(
    @InjectQueue(IDEMPOTENCY_CLEANUP_QUEUE) private readonly queue: Queue,
    @Inject(TenantModel.name) private readonly tenantModel: typeof TenantModel,
    private readonly tenantConnectionFactory: TenantConnectionFactory,
  ) {
    super();
  }

  public async onApplicationBootstrap(): Promise<void> {
    try {
      await this.queue.setGlobalConcurrency(1);
      await this.queue.upsertJobScheduler(
        IDEMPOTENCY_CLEANUP_QUEUE,
        { pattern: CLEANUP_SCHEDULE },
        { opts: { removeOnComplete: true, removeOnFail: true } },
      );
    } catch (error) {
      this.logger.error('Failed to schedule idempotency cleanup', error);
    }
  }

  public async process(): Promise<void> {
    const tenants = await this.tenantModel
      .query()
      .select('organizationId')
      .whereNotNull('initializedAt')
      .whereNotNull('seededAt')
      .where((builder) => {
        builder.where('isDeleting', false).orWhereNull('isDeleting');
      });

    for (const { organizationId } of tenants) {
      try {
        await this.deleteExpiredRequests(organizationId);
      } catch (error) {
        this.logger.error(
          `Failed to clean up idempotency records for organization ${organizationId}`,
          error,
        );
      }
    }
  }

  private async deleteExpiredRequests(organizationId: string): Promise<void> {
    const knex = this.tenantConnectionFactory.createTenantKnex(organizationId);

    try {
      let deletedCount: number;
      do {
        // Knex's MySQL DELETE builder omits LIMIT and ORDER BY.
        const [result] = await knex.raw<[{ affectedRows: number }]>(
          `DELETE FROM ?? WHERE ?? <= ${IDEMPOTENCY_EXPIRATION_CUTOFF_SQL} ORDER BY ?? LIMIT ?`,
          [
            IDEMPOTENT_REQUESTS_TABLE,
            'completedAt',
            'completedAt',
            DELETE_BATCH_SIZE,
          ],
        );
        deletedCount = result.affectedRows;
      } while (deletedCount === DELETE_BATCH_SIZE);
    } finally {
      await knex.destroy();
    }
  }
}
