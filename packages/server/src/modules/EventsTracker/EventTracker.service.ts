import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import { ImportAls } from '../Import/ImportALS';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { runAfterTransaction } from '../Tenancy/TenancyDB/TransactionsHooks';
import { POSTHOG_PROVIDER } from './PostHog.constants';

export interface IdentifyMessage {
  distinctId: string;
  properties?: Record<string | number, any>;
  disableGeoip?: boolean;
}

export interface EventMessage extends IdentifyMessage {
  event: string;
  groups?: Record<string, string | number>; // Mapping of group type to group id
  sendFeatureFlags?: boolean;
  timestamp?: Date;
  uuid?: string;
}

@Injectable()
export class EventTrackerService {
  private readonly logger = new Logger(EventTrackerService.name);

  /** Resolve event ownership and import scope independently of the PostHog client. */
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly cls: ClsService,
    private readonly imports: ImportAls,
    @Inject(POSTHOG_PROVIDER) private readonly posthog: any,
  ) {}

  /** Skip all tracking for disabled installations and trial imports that roll back. */
  private get canTrack(): boolean {
    return !!this.posthog && !this.imports.isImportPreview;
  }

  /**
   * Retrieves the distinct id of the given tenant and user.
   * @param {number} tenantId - Tenant id.
   * @param {number} userId - System user id.
   * @returns {string}
   */
  public getDistinctId(
    tenantId: number | undefined | null,
    userId: number,
  ): string {
    return tenantId ? `tenant-${tenantId}-user-${userId}` : `user-${userId}`;
  }

  /**
   * Tracks an event for an explicit identity without relying on the request
   * tenancy context. Useful for authentication/onboarding events that happen
   * before the tenant database is initialized.
   * @param {EventMessage} event - The event to track.
   */
  public trackEventForIdentity(event: EventMessage): void {
    // Cannot continue if PostHog is not configured or the import is a preview.
    if (!this.canTrack) return;

    try {
      const tenantId = event.properties?.tenantId;
      this.posthog.capture(
        tenantId == null
          ? event
          : {
              ...event,
              groups: { ...event.groups, organization: String(tenantId) },
            },
      );
    } catch (_error) {
      // Tracking must never break the business flow.
    }
  }

  /** Attribute verified system work to its workspace without creating a user profile. */
  public trackEventForTenant(
    tenantId: number,
    event: Omit<EventMessage, 'distinctId'>,
  ): void {
    if (!Number.isSafeInteger(tenantId) || tenantId <= 0) return;
    this.trackEventForIdentity({
      ...event,
      distinctId: `tenant-${tenantId}-system`,
      properties: {
        ...event.properties,
        tenantId,
        actorType: 'system',
        $process_person_profile: false,
      },
    });
  }

  /**
   * Tracks workspace activity, skipping database lookups for disabled tracking,
   * import previews and jobs without a user.
   *
   * @param event - Event details to enrich with the workspace and user IDs.
   */
  public async trackEvent(
    event: Omit<EventMessage, 'distinctId'>,
  ): Promise<void> {
    if (!this.canTrack) return;

    // Webhooks can temporarily assume a workspace member for permission checks.
    const systemTenantId = this.cls.get<number>('systemActorTenantId');
    if (systemTenantId != null) {
      this.trackEventForTenant(systemTenantId, event);
      return;
    }

    if (this.cls.get<number>('userId') == null) {
      // Only verified jobs supply a system tenant ID. Public requests may also have an organization ID.
      const tenantId = this.cls.get<number>('tenantId');
      if (tenantId != null) this.trackEventForTenant(tenantId, event);
      return;
    }

    try {
      const tenant = await this.tenancyContext.getTenant();
      const authorizedUser = await this.tenancyContext.getSystemUser();
      if (!tenant || !authorizedUser) return;

      this.trackEventForIdentity({
        ...event,
        distinctId: this.getDistinctId(tenant.id, authorizedUser.id),
        properties: {
          ...event.properties,
          tenantId: tenant.id,
          userId: authorizedUser.id,
        },
      });
    } catch {
      // Isolate tracking and identity lookup failures from the business operation.
      this.logger.warn(`Could not track PostHog event "${event.event}".`);
    }
  }

  /** Defer capture until the write succeeds without blocking the transaction's event listeners. */
  public trackEventAfterCommit(
    trx: Knex.Transaction | undefined,
    event: Omit<EventMessage, 'distinctId'>,
  ): void {
    if (!this.canTrack) return;
    runAfterTransaction(
      trx,
      /** Resolve the actor in the originating async context after commit. */
      () => this.trackEvent(event),
    );
  }
}
