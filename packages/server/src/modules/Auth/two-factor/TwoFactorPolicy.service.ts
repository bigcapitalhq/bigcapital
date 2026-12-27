import { Inject, Injectable, Optional } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { TenantMetadata } from '@/modules/System/models/TenantMetadataModel';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { UserTenant } from '@/modules/System/models/UserTenant.model';

/**
 * How long the "require two-factor" flag of an organization is cached in
 * memory, as it is read on every signed-in request.
 */
const CACHE_TTL_MS = 30 * 1000;

/**
 * The organization setting "require two-factor authentication for all users"
 * (`tenants_metadata.require_two_factor`).
 */
@Injectable()
export class TwoFactorPolicyService {
  private readonly cache = new Map<string, { value: boolean; at: number }>();

  /** Resolve the policy models and publish changes to the organization requirement. */
  constructor(
    @Inject(TenantMetadata.name)
    private readonly tenantMetadataModel: typeof TenantMetadata,

    @Inject(TenantModel.name)
    private readonly tenantModel: typeof TenantModel,

    private readonly eventEmitter: EventEmitter2,

    @Optional()
    @Inject(UserTenant.name)
    private readonly userTenantModel?: typeof UserTenant,
  ) {}

  /**
   * Whether the tenant requires two-factor authentication.
   */
  public async isRequiredForTenant(tenantId: number): Promise<boolean> {
    const metadata = await this.tenantMetadataModel
      .query()
      .findOne({ tenantId });

    return !!metadata?.requireTwoFactor;
  }

  /**
   * Whether the organization requires two-factor authentication (cached).
   */
  public async isRequiredForOrganization(
    organizationId: string,
  ): Promise<boolean> {
    const cached = this.cache.get(organizationId);

    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.value;
    }
    const tenant = await this.tenantModel.query().findOne({ organizationId });
    const value = tenant ? await this.isRequiredForTenant(tenant.id) : false;

    if (this.cache.size > 10000) {
      this.cache.clear();
    }
    this.cache.set(organizationId, { value, at: Date.now() });
    return value;
  }

  /**
   * Whether any active organization the user belongs to requires two-factor
   * authentication (resolved server-side without relying on request headers).
   */
  public async isRequiredForUser(
    userId: number,
    fallbackTenantId?: number | null,
  ): Promise<boolean> {
    const tenantIds = new Set<number>();

    if (this.userTenantModel) {
      const memberships = await this.userTenantModel
        .query()
        .where('userId', userId)
        .withGraphFetched('tenant');

      for (const membership of memberships) {
        if (membership.tenant?.isActive) {
          tenantIds.add(membership.tenant.id);
        }
      }
    }

    if (tenantIds.size === 0 && fallbackTenantId) {
      const tenant = await this.tenantModel.query().findById(fallbackTenantId);
      if (tenant?.isActive) {
        tenantIds.add(tenant.id);
      }
    }

    for (const tenantId of tenantIds) {
      if (await this.isRequiredForTenant(tenantId)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Updates the organization requirement and reports a change without revealing its state.
   */
  public async setRequired(
    tenantId: number,
    organizationId: string,
    required: boolean,
  ): Promise<void> {
    const changed = await this.tenantMetadataModel
      .query()
      .patch({ requireTwoFactor: !!required })
      .where('tenantId', tenantId)
      .whereNot('requireTwoFactor', !!required);

    this.cache.delete(organizationId);
    if (changed) {
      await this.eventEmitter.emitAsync(events.settings.preferencesChanged, {
        changes: [{ group: 'organization', key: 'require_two_factor' }],
      });
    }
  }
}
