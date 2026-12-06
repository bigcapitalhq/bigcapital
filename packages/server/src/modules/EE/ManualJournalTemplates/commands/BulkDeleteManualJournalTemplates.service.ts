import { Inject, Injectable } from '@nestjs/common';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { ManualJournalTemplate } from '../models/ManualJournalTemplate';

@Injectable()
export class BulkDeleteManualJournalTemplates {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
  ) {}

  async bulkDelete(ids: number[]): Promise<void> {
    await this.templateModel().query().whereIn('id', ids).delete();
  }
}
