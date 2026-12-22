import { BaseModel } from '@/models/Model';

export class ManualJournalProject extends BaseModel {
  name: string;
  contactId?: number;

  static get tableName() {
    return 'projects';
  }
}
