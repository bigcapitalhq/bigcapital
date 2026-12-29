import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { SystemUser } from '../System/models/SystemUser';
import { TenantModel } from '../System/models/TenantModel';

@Injectable()
export class TenancyContext {
  constructor(
    private readonly cls: ClsService,

    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    @Inject(TenantModel.name)
    private readonly systemTenantModel: typeof TenantModel,
  ) {}

  /**
   * Reads the workspace ID from the current request or job context without
   * querying the database. System jobs can use this without a signed-in user.
   *
   * @throws If the context has no organization ID.
   */
  getOrganizationId(): string {
    const organizationId = this.cls.get<string>('organizationId');

    if (!organizationId) {
      throw new Error('Tenant not found');
    }
    return organizationId;
  }

  /**
   * Looks up the tenant for the current workspace in the system database.
   *
   * @param withMetadata - Include the tenant's organization metadata.
   * @returns A query that resolves to the tenant or undefined if it no longer exists.
   * @throws If the context has no organization ID.
   */
  getTenant(withMetadata: boolean = false) {
    const organizationId = this.getOrganizationId();
    const query = this.systemTenantModel.query().findOne({ organizationId });

    if (withMetadata) {
      query.withGraphFetched('metadata');
    }
    return query;
  }

  /**
   * Returns the current workspace's metadata when available.
   */
  async getTenantMetadata() {
    const tenant = await this.getTenant(true);

    return tenant?.metadata;
  }

  /**
   * Retrieves the current system user.
   * @returns {Promise<SystemUser>}
   */
  getSystemUser() {
    // Get the user from the request headers.
    const userId = this.cls.get('userId');

    return this.systemUserModel.query().findById(userId);
  }

  /**
   * Resolves the workspace and user IDs for a job initiated by a user.
   * Both records must exist. For automated jobs that only need the workspace,
   * use {@link getOrganizationId}.
   */
  async getTenantJobPayload() {
    const tenant = await this.getTenant();
    const user = await this.getSystemUser();

    const organizationId = tenant.organizationId;
    const userId = user.id;

    return { organizationId, userId };
  }
}
