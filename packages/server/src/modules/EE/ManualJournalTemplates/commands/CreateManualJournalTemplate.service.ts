import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import { PrepareManualJournalTemplate } from './PrepareManualJournalTemplate.service';
import type {
  ManualJournalTemplateDto,
  ManualJournalTemplateResponseDto,
} from '../dtos/ManualJournalTemplate.dto';
import {
  manualJournalTemplateEvents,
  type ManualJournalTemplateCreatedPayload,
  type ManualJournalTemplateCreatingPayload,
} from '../ManualJournalTemplates.events';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';
import { ManualJournalTemplateTransformer } from '../queries/ManualJournalTemplate.transformer';

@Injectable()
export class CreateManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly prepareTemplate: PrepareManualJournalTemplate,
    private readonly transformer: TransformerInjectable,
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
  ) {}

  async create(
    dto: ManualJournalTemplateDto,
  ): Promise<ManualJournalTemplateResponseDto> {
    const preparedTemplate = await this.prepareTemplate.prepare(dto);

    return this.uow.withTransaction(async (trx) => {
      const payload: ManualJournalTemplateCreatingPayload = {
        templateDTO: dto,
        trx,
      };
      await this.eventEmitter.emitAsync(
        manualJournalTemplateEvents.onCreating,
        payload,
      );

      const template = await this.templateModel()
        .query(trx)
        .insertGraph(preparedTemplate);

      await this.eventEmitter.emitAsync(manualJournalTemplateEvents.onCreated, {
        ...payload,
        template,
        templateId: template.id,
      } satisfies ManualJournalTemplateCreatedPayload);

      return this.transformer.transform(
        template,
        new ManualJournalTemplateTransformer(),
      );
    });
  }
}
