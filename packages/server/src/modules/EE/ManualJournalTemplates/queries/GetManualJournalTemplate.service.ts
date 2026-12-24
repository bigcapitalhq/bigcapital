import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import type { ManualJournalTemplateResponseDto } from '../dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';
import { ManualJournalTemplateTransformer } from './ManualJournalTemplate.transformer';

@Injectable()
export class GetManualJournalTemplate {
  constructor(
    private readonly transformer: TransformerInjectable,
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
  ) {}

  async get(id: number): Promise<ManualJournalTemplateResponseDto> {
    const template = await this.templateModel()
      .query()
      .findById(id)
      .withGraphFetched('entries')
      .throwIfNotFound();
    return this.transformer.transform(
      template,
      new ManualJournalTemplateTransformer(),
    );
  }
}
