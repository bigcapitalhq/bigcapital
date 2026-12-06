import { BaseModel } from '@/models/Model';
import type { AccountingBasis } from '@/common/types/AccountingBasis';
import type { ManualJournalTemplateEntryDto } from '../dtos/ManualJournalTemplate.dto';

export class ManualJournalTemplate extends BaseModel {
  name: string;
  description: string;
  reference: string | null;
  basis: AccountingBasis | null;
  currencyCode: string;
  enterAmount: boolean;
  entries: ManualJournalTemplateEntryDto[];

  static get tableName() {
    return 'manual_journal_templates';
  }

  static get jsonAttributes() {
    return ['entries'];
  }

  $parseDatabaseJson(json: Record<string, unknown>) {
    const parsed = super.$parseDatabaseJson(json);
    if (parsed.enterAmount !== undefined) {
      parsed.enterAmount = Boolean(parsed.enterAmount);
    }
    return parsed;
  }
}
