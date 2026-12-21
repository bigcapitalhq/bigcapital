import { Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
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
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly cls: ClsService,
    @Inject(POSTHOG_PROVIDER) private readonly posthog: any,
  ) {}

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
    // Cannot continue if the Posthog not configured.
    if (!this.posthog) return;

    try {
      this.posthog.capture(event);
    } catch (_error) {
      // Tracking must never break the business flow.
    }
  }

  /**
   * Tracks activity for the current workspace user. Skips database lookups
   * and event capture when tracking is disabled or a system job has no user.
   *
   * @param event - Event details to enrich with the workspace and user IDs.
   */
  public trackEvent(event: Omit<EventMessage, 'distinctId'>) {
    return this.trackEvents([event]);
  }

  /** Resolve the workspace and user once for all events from a single action. */
  public async trackEvents(
    events: readonly Omit<EventMessage, 'distinctId'>[],
  ): Promise<void> {
    if (
      !events.length ||
      !this.posthog ||
      this.cls.get<number>('userId') == null
    ) {
      return;
    }

    const tenant = await this.tenancyContext.getTenant();
    const authorizedUser = await this.tenancyContext.getSystemUser();

    if (!tenant || !authorizedUser) {
      throw new Error('Tenant or authorized user not found');
    }
    const distinctId = this.getDistinctId(tenant.id, authorizedUser.id);
    for (const event of events) {
      this.trackEventForIdentity({
        ...event,
        distinctId,
        properties: {
          ...event.properties,
          tenantId: tenant.id,
          userId: authorizedUser.id,
        },
      });
    }
  }
}
