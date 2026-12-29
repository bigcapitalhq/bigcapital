import { SystemModel } from '@/modules/System/models/SystemModel';

/** Stores the current free transaction count for one Cloud organization. */
export class TenantTransactionUsage extends SystemModel {
  static tableName = 'tenant_transaction_usage';
  static idColumn = 'tenantId';

  readonly tenantId!: number;
  readonly used!: number;
}
