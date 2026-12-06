import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { PrepareManualJournalTemplate } from './PrepareManualJournalTemplate.service';
import type { ManualJournalTemplateDto } from '../dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class EditManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly prepareTemplate: PrepareManualJournalTemplate,
  ) {}

  async update(id: number, dto: ManualJournalTemplateDto): Promise<void> {
    const template = await this.prepareTemplate.prepare(dto);
    await this.templateModel()
      .query()
      .findById(id)
      .patch(template)
      .throwIfNotFound();
  }
}
