import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import {
  manualJournalTemplateEvents,
  type ManualJournalTemplateDeletingPayload,
} from '../ManualJournalTemplates.events';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class DeleteManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
  ) {}

  async delete(id: number): Promise<void> {
    await this.uow.withTransaction(async (trx) => {
      const model = this.templateModel();
      const oldTemplate = await model.query(trx).findById(id).forUpdate();
      if (!oldTemplate) {
        throw new NotFoundException('Journal template not found.');
      }

      const payload: ManualJournalTemplateDeletingPayload = {
        templateId: id,
        oldTemplate,
        trx,
      };
      await this.eventEmitter.emitAsync(
        manualJournalTemplateEvents.onDeleting,
        payload,
      );

      await model.query(trx).deleteById(id);

      await this.eventEmitter.emitAsync(
        manualJournalTemplateEvents.onDeleted,
        payload,
      );
    });
  }
}
