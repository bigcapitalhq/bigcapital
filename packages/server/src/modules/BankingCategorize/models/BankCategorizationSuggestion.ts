import { BaseModel } from '@/models/Model';

export class BankCategorizationSuggestion extends BaseModel {
  feedId: number;
  inputVersion: string;
  source: 'history' | 'ai';
  transactionType: 'other_expense' | 'other_income';
  creditAccountId: number;
  historyCount: number | null;
  model: string | null;
  outcome: 'pending' | 'dismissed' | 'accepted' | 'edited';
  reviewedBy: number | null;
  finalAccountId: number | null;

  /** Returns the tenant table containing proposed bank categories. */
  static get tableName() {
    return 'bank_categorization_suggestions';
  }

  /** Records when a suggestion was proposed and reviewed. */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }
}
