import { Model } from 'objection';
import type { QueryBuilder } from 'objection';
import { BankRuleCondition } from './BankRuleCondition';
import { BankRuleAssignCategory, BankRuleConditionType } from '../types';
import { TenantBaseModel } from '@/modules/System/models/TenantBaseModel';

export class BankRule extends TenantBaseModel {
  public readonly id!: number;
  public readonly name!: string;
  public readonly order!: number;
  public readonly applyIfAccountId!: number;
  public readonly applyIfTransactionType!: string;
  public readonly assignCategory!: BankRuleAssignCategory;
  public readonly assignAccountId!: number;
  public readonly assignPayee!: string;
  public readonly assignMemo!: string;
  public readonly conditionsType!: BankRuleConditionType;

  public readonly conditions!: BankRuleCondition[];

  public readonly createdAt: string;
  public readonly updatedAt: string;

  /**
   * Table name
   */
  static get tableName() {
    return 'bank_rules';
  }

  /**
   * Timestamps columns.
   */
  static get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Virtual attributes.
   */
  static get virtualAttributes() {
    return [];
  }

  static get modifiers() {
    return {
      inPriorityOrder(query: QueryBuilder<BankRule>) {
        // Preserve the matching precedence of legacy rules with tied priorities.
        query
          .orderByRaw('coalesce(??, 0), ?? is null', [
            'order',
            'applyIfAccountId',
          ])
          .orderBy('id');
      },
    };
  }

  /**
   * Relationship mapping.
   */
  static get relationMappings() {
    const { BankRuleCondition } = require('./BankRuleCondition');
    const { Account } = require('../../Accounts/models/Account.model');

    return {
      /**
       * Sale invoice associated entries.
       */
      conditions: {
        relation: Model.HasManyRelation,
        modelClass: BankRuleCondition,
        join: {
          from: 'bank_rules.id',
          to: 'bank_rule_conditions.ruleId',
        },
      },

      /**
       * Bank rule may associated to the assign account.
       */
      assignAccount: {
        relation: Model.BelongsToOneRelation,
        modelClass: Account,
        join: {
          from: 'bank_rules.assignAccountId',
          to: 'accounts.id',
        },
      },
    };
  }
}
