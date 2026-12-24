import { ClsService } from 'nestjs-cls';
import { Inject, Injectable } from '@nestjs/common';
import { SystemPlaidItem } from '../models/SystemPlaidItem';
import { TenantModel } from '@/modules/System/models/TenantModel';

@Injectable()
export class SetupPlaidItemTenantService {
  constructor(
    private readonly clsService: ClsService,

    @Inject(SystemPlaidItem.name)
    private readonly systemPlaidItemModel: typeof SystemPlaidItem,

    @Inject(TenantModel.name)
    private readonly tenantModel: typeof TenantModel,
  ) {}

  /**
   * Runs a Plaid import or verified webhook as the system in the workspace
   * that owns the item. The callback gets an isolated context with no user ID.
   * The caller's workspace and user stay unchanged.
   *
   * @param plaidItemId - Plaid's external item ID stored in the system database.
   * @param callback - Work to run with the owning tenant's system ID.
   * @returns The callback's resolved result.
   * @throws If the item or its tenant cannot be found, or the callback fails.
   */
  public async setupPlaidTenant<T>(
    plaidItemId: string,
    callback: (tenantId: number) => T | Promise<T>,
  ): Promise<T> {
    const plaidItem = await this.systemPlaidItemModel
      .query()
      .findOne({ plaidItemId });

    if (!plaidItem) {
      throw new Error('Plaid item not found');
    }
    const tenant = await this.tenantModel
      .query()
      .findOne({ id: plaidItem.tenantId })
      .throwIfNotFound();

    // Copy the store to retain the tenant database and model providers resolved by CLS.
    const context = {
      ...this.clsService.get(),
      organizationId: tenant.organizationId,
      tenantId: tenant.id,
      userId: undefined,
    };
    return this.clsService.runWith(context, () => callback(tenant.id));
  }
}
