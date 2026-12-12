import { BaseModel } from '@/models/Model';
import { Model } from 'objection';

export class SystemPlaidItem extends BaseModel {
  tenantId: number;
  plaidItemId: string;

  /**
   * Table name.
   */
  static get tableName() {
    return 'plaid_items';
  }

  /**
   * Timestamps columns.
   */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Virtual attributes.
   */
  static get virtualAttributes() {
    return [];
  }

  /**
   * Maps each Plaid item directly to the workspace that owns the connection.
   */
  static get relationMappings() {
    const { TenantModel } = require('../../System/models/TenantModel');

    return {
      tenant: {
        relation: Model.BelongsToOneRelation,
        modelClass: TenantModel,
        join: {
          from: 'plaid_items.tenantId',
          to: 'tenants.id',
        },
      },
    };
  }
}
