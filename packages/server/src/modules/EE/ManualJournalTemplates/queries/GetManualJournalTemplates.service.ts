import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TransformerInjectable } from '@/modules/Transformer/TransformerInjectable.service';
import type { ManualJournalTemplateSummaryDto } from '../dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';
import { ManualJournalTemplateSummaryTransformer } from './ManualJournalTemplateSummary.transformer';

@Injectable()
export class GetManualJournalTemplates {
  constructor(
    private readonly transformer: TransformerInjectable,
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
  ) {}

  async list(): Promise<ManualJournalTemplateSummaryDto[]> {
    const templates = await this.templateModel()
      .query()
      .select('id', 'name', 'basis', 'currencyCode', 'enterAmount')
      .orderBy(['name', 'id']);
    return this.transformer.transform(
      templates,
      new ManualJournalTemplateSummaryTransformer(),
    );
  }
}
