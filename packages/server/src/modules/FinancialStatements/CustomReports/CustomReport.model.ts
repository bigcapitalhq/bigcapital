import { TenantBaseModel } from '@/modules/System/models/TenantBaseModel';

export class CustomReport extends TenantBaseModel {
  static tableName = 'custom_reports';
  static jsonAttributes = ['configuration'];
  name!: string;
  description!: string;
  visibility!: 'private' | 'organization';
  reportType!: string;
  configuration!: Record<string, unknown>;
  configurationVersion!: number;
  createdBy!: number;
  updatedAt!: Date;

  /** Maintain the report modification time on edits. */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }
}
