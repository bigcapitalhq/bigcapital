import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ManualJournalTemplateResponseDto } from '../dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class GetManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
  ) {}

  async get(id: number): Promise<ManualJournalTemplateResponseDto> {
    return this.templateModel().query().findById(id).throwIfNotFound();
  }
}
