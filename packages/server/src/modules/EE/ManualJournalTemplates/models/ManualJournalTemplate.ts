import { Model } from 'objection';
import { BaseModel } from '@/models/Model';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import type { ManualJournalTemplateEntry } from './ManualJournalTemplateEntry';

export class ManualJournalTemplate extends BaseModel {
  name: string;
  description: string;
  reference: string | null;
  basis: AccountingBasis | null;
  currencyCode: string;
  enterAmount: boolean;
  entries!: ManualJournalTemplateEntry[];

  static get tableName() {
    return 'manual_journal_templates';
  }

  static get relationMappings() {
    const {
      ManualJournalTemplateEntry,
    } = require('./ManualJournalTemplateEntry');

    return {
      entries: {
        relation: Model.HasManyRelation,
        modelClass: ManualJournalTemplateEntry,
        join: {
          from: 'manual_journal_templates.id',
          to: 'manual_journal_templates_entries.manualJournalTemplateId',
        },
        filter(query) {
          query.orderBy('index', 'ASC');
        },
      },
    };
  }

  $parseDatabaseJson(json: Record<string, unknown>) {
    const parsed = super.$parseDatabaseJson(json);
    if (parsed.enterAmount !== undefined) {
      parsed.enterAmount = Boolean(parsed.enterAmount);
    }
    return parsed;
  }
}
