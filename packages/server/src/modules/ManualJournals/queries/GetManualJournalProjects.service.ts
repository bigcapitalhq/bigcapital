import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ManualJournalProjectDto } from '../dtos/ManualJournalResponse.dto';
import { ManualJournalProject } from '../models/ManualJournalProject';

@Injectable()
export class GetManualJournalProjects {
  constructor(
    @Inject(ManualJournalProject.name)
    private readonly projectModel: TenantModelProxy<
      typeof ManualJournalProject
    >,
  ) {}

  async getProjects(): Promise<ManualJournalProjectDto[]> {
    return this.projectModel()
      .query()
      .select('id', 'name')
      .whereNotNull('name')
      .orderBy(['name', 'id']);
  }
}
