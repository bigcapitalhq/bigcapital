import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { PrepareManualJournalTemplate } from './PrepareManualJournalTemplate.service';
import type { ManualJournalTemplateDto } from '../dtos/ManualJournalTemplate.dto';
import {
  manualJournalTemplateEvents,
  type ManualJournalTemplateEditedPayload,
  type ManualJournalTemplateEditingPayload,
} from '../ManualJournalTemplates.events';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class EditManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly prepareTemplate: PrepareManualJournalTemplate,
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
  ) {}

  async update(id: number, dto: ManualJournalTemplateDto): Promise<void> {
    const preparedTemplate = await this.prepareTemplate.prepare(dto);
    const { entries, ...templateFields } = preparedTemplate;

    await this.uow.withTransaction(async (trx) => {
      const model = this.templateModel();
      const oldTemplate = await model
        .query(trx)
        .findById(id)
        .forUpdate()
        .throwIfNotFound();
      const payload: ManualJournalTemplateEditingPayload = {
        templateId: id,
        oldTemplate,
        templateDTO: dto,
        trx,
      };
      await this.eventEmitter.emitAsync(
        manualJournalTemplateEvents.onEditing,
        payload,
      );

      await model
        .query(trx)
        .patchAndFetchById(id, templateFields)
        .throwIfNotFound();

      // The template lines are fully replaced on each edit, matching the way
      // recurring journal entries are updated.
      await oldTemplate.$relatedQuery('entries', trx).delete();
      if (entries.length) {
        await oldTemplate.$relatedQuery('entries', trx).insertGraph(entries);
      }

      const template = await model
        .query(trx)
        .findById(id)
        .withGraphFetched('entries')
        .throwIfNotFound();

      await this.eventEmitter.emitAsync(manualJournalTemplateEvents.onEdited, {
        ...payload,
        template,
      } satisfies ManualJournalTemplateEditedPayload);
    });
  }
}
