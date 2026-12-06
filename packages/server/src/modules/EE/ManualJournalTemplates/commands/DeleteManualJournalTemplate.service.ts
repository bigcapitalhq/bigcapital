import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class DeleteManualJournalTemplate {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
  ) {}

  async delete(id: number): Promise<void> {
    const deleted = await this.templateModel().query().deleteById(id);
    if (!deleted) {
      throw new NotFoundException('Journal template not found.');
    }
  }
}
