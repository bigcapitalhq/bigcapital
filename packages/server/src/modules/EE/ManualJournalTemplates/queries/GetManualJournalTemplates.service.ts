import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ManualJournalTemplateSummaryDto } from '../dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class GetManualJournalTemplates {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
  ) {}

  async list(): Promise<ManualJournalTemplateSummaryDto[]> {
    return this.templateModel()
      .query()
      .select('id', 'name', 'basis', 'currencyCode', 'enterAmount')
      .orderBy(['name', 'id']);
  }
}
