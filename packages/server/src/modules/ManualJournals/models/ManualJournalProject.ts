import { BaseModel } from '@/models/Model';

export class ManualJournalProject extends BaseModel {
  name: string;

  static get tableName() {
    return 'projects';
  }
}
