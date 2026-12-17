import { Transformer } from '@/modules/Transformer/Transformer';

export class GetAuthedAccountTransformer extends Transformer {
  /**
   * Exposes the documented account fields available before verification.
   * @returns {Array}
   */
  public includeAttributes = (): string[] => {
    return [
      'id',
      'firstName',
      'lastName',
      'email',
      'active',
      'language',
      'tenantId',
      'verified',
    ];
  };

  /**
   * Excludes sensitive and internal fields by default.
   * @returns {Array}
   */
  public excludeAttributes = (): string[] => {
    return ['*'];
  };
}
