import { BaseModel } from '@/models/Model';

export class ShopifyInstallation extends BaseModel {
  static tableName = 'shopify_installations';
  tenantId: number;
  shopId: string;
  generation: string;
  connectedAtMs: number;
}
