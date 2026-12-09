import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import {
  IOrganizationBuiltEventPayload,
  IOrganizationSetupFailedEventPayload,
  IOrganizationSetupStartedEventPayload,
} from '../../Organization/Organization.types';
import { EventTrackerService } from '../EventTracker.service';
import {
  ORGANIZATION_SETUP_COMPLETED,
  ORGANIZATION_SETUP_FAILED,
  ORGANIZATION_SETUP_STARTED,
} from '../event-tracker';

@Injectable()
export class OrganizationEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /**
   * Tracks the start of the organization database setup.
   */
  @OnEvent(events.organization.setupStarted)
  public handleTrackSetupStartedEvent({
    tenant,
    systemUser,
    buildDTO,
  }: IOrganizationSetupStartedEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(tenant.id, systemUser.id),
      event: ORGANIZATION_SETUP_STARTED,
      properties: {
        userId: systemUser.id,
        tenantId: tenant.id,
        organizationId: tenant.organizationId,
        baseCurrency: buildDTO.baseCurrency,
        fiscalYear: buildDTO.fiscalYear,
        industry: buildDTO.industry,
        location: buildDTO.location,
        timezone: buildDTO.timezone,
        language: buildDTO.language,
      },
    });
  }

  /**
   * Tracks the completion of the organization database setup.
   */
  @OnEvent(events.organization.built)
  public handleTrackSetupCompletedEvent({
    tenant,
    systemUser,
  }: IOrganizationBuiltEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(tenant.id, systemUser.id),
      event: ORGANIZATION_SETUP_COMPLETED,
      properties: {
        userId: systemUser.id,
        tenantId: tenant.id,
        organizationId: tenant.organizationId,
      },
    });
  }

  /**
   * Tracks a failed organization database setup.
   */
  @OnEvent(events.organization.setupFailed)
  public handleTrackSetupFailedEvent({
    tenantId,
    organizationId,
    userId,
    errorName,
  }: IOrganizationSetupFailedEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(tenantId, userId),
      event: ORGANIZATION_SETUP_FAILED,
      properties: {
        userId,
        tenantId,
        organizationId,
        errorName,
      },
    });
  }
}
