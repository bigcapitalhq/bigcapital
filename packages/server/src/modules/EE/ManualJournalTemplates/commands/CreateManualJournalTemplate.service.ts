import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { PrepareManualJournalTemplate } from './PrepareManualJournalTemplate.service';
import type {
  ManualJournalTemplateDto,
  ManualJournalTemplateResponseDto,
} from '../dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class CreateManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly prepareTemplate: PrepareManualJournalTemplate,
  ) {}

  async create(
    dto: ManualJournalTemplateDto,
  ): Promise<ManualJournalTemplateResponseDto> {
    const template = await this.prepareTemplate.prepare(dto);
    return this.templateModel().query().insert(template);
  }
}
