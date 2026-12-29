import { SystemModel } from '@/modules/System/models/SystemModel';

/** The encrypted credential shared by all organizations on one installation. */
export class EnterpriseLicense extends SystemModel {
  readonly slug!: string;
  readonly encryptedKey!: string;

  /**
   * Maps the installation credential to its system database table.
   */
  static get tableName() {
    return 'enterprise_license';
  }

  /**
   * Keeps the encrypted key out of serialized model responses.
   */
  $formatJson(json: Record<string, unknown>) {
    const formatted = super.$formatJson(json);
    delete formatted.encryptedKey;
    return formatted;
  }
}
