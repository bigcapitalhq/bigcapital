import { Model } from 'objection';
import { BaseModel } from '@/models/Model';
import type { JournalTemplateSide } from '../dtos/ManualJournalTemplate.dto';
import type { ManualJournalTemplate } from './ManualJournalTemplate';

export class ManualJournalTemplateEntry extends BaseModel {
  index: number;
  accountId: number;
  side: JournalTemplateSide;
  amount: number | null;
  note: string | null;

  manualJournalTemplate?: ManualJournalTemplate;

  /**
   * Table name.
   */
  static get tableName() {
    return 'manual_journal_templates_entries';
  }

  /**
   * Model timestamps.
   */
  get timestamps() {
    return [];
  }

  /**
   * Relationship mapping.
   */
  static get relationMappings() {
    const { ManualJournalTemplate } = require('./ManualJournalTemplate');

    return {
      manualJournalTemplate: {
        relation: Model.BelongsToOneRelation,
        modelClass: ManualJournalTemplate,
        join: {
          from: 'manual_journal_templates_entries.manualJournalTemplateId',
          to: 'manual_journal_templates.id',
        },
      },
    };
  }
}
