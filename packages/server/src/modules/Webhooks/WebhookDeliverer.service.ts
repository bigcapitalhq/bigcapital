import { Injectable, Inject, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import type { Knex } from 'knex';
import { Webhook } from './models/Webhook.model';
import { WebhookDelivery } from './models/WebhookDelivery.model';

import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { WebhookDeliveryQueue, WebhookDeliveryJob } from './constants';
import { ClsService } from 'nestjs-cls';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import type { WebhookDeliveryQueueJobPayload } from './Webhooks.types';

@Injectable()
export class WebhookDelivererService {
  private readonly logger = new Logger(WebhookDelivererService.name);

  constructor(
    @InjectQueue(WebhookDeliveryQueue)
    private readonly webhookDeliveryQueue: Queue,
    @Inject(Webhook.name)
    private readonly webhookModel: TenantModelProxy<typeof Webhook>,
    @Inject(WebhookDelivery.name)
    private readonly webhookDeliveryModel: TenantModelProxy<
      typeof WebhookDelivery
    >,
    private readonly clsService: ClsService,
  ) {}

  /**
   * Finds active webhooks matching the entity and action, then enqueues delivery jobs.
   */
  public async enqueueMatchingWebhooks(
    entity: string,
    action: string,
    data: Record<string, any>,
    trx?: Knex.Transaction,
  ): Promise<void> {
    const webhooks = await this.webhookModel()
      .query(trx)
      .where('entity', entity)
      .where('is_active', true);

    const matchingWebhooks = webhooks.filter((webhook) => {
      return webhook.events.includes(action);
    });

    if (matchingWebhooks.length === 0) {
      return;
    }

    const eventType = `${entity}.${action}`;
    const payload = { event: eventType, data };
    const organizationId = this.clsService.get('organizationId');
    const userId = this.clsService.get('userId');

    for (const webhook of matchingWebhooks) {
      const delivery = await this.webhookDeliveryModel().query(trx).insert({
        webhookId: webhook.id,
        eventType,
        payload,
        attemptCount: 0,
      });

      const job = {
        webhookId: webhook.id,
        eventType,
        payload,
        organizationId,
        userId,
        deliveryId: delivery.id,
      };

      if (!trx) {
        await this.webhookDeliveryQueue.add(WebhookDeliveryJob, job);
        continue;
      }

      runAfterTransaction(trx, () => {
        return this.enqueueCommittedDelivery(job).catch((error: unknown) => {
          this.logger.error(
            `Failed to enqueue webhook delivery ${job.deliveryId}.`,
            error,
          );
        });
      });
    }
  }

  private async enqueueCommittedDelivery(
    job: WebhookDeliveryQueueJobPayload,
  ): Promise<void> {
    // Knex resolves the completion promise for an explicit rollback without an error.
    const delivery = await this.webhookDeliveryModel()
      .query()
      .findById(job.deliveryId)
      .select('id');
    if (delivery) {
      await this.webhookDeliveryQueue.add(WebhookDeliveryJob, job);
    }
  }
}
