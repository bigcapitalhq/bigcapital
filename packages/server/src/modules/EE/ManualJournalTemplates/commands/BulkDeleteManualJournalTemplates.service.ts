import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import {
  manualJournalTemplateEvents,
  type ManualJournalTemplatesBulkDeletingPayload,
} from '../ManualJournalTemplates.events';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class BulkDeleteManualJournalTemplates {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
  ) {}

  async bulkDelete(ids: number[]): Promise<void> {
    await this.uow.withTransaction(async (trx) => {
      const model = this.templateModel();
      const oldTemplates = await model
        .query(trx)
        .findByIds(ids)
        .orderBy('id')
        .forUpdate();
      if (oldTemplates.length === 0) return;

      const templateIds = oldTemplates.map(({ id }) => id);
      const payload: ManualJournalTemplatesBulkDeletingPayload = {
        templateIds,
        oldTemplates,
        trx,
      };
      await this.eventEmitter.emitAsync(
        manualJournalTemplateEvents.onBulkDeleting,
        payload,
      );

      await model.query(trx).whereIn('id', templateIds).delete();

      await this.eventEmitter.emitAsync(
        manualJournalTemplateEvents.onBulkDeleted,
        payload,
      );
    });
  }
}
