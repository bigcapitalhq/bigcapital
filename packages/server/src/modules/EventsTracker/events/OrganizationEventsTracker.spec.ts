import { OrganizationEventsTracker } from './OrganizationEventsTracker';
import {
  ORGANIZATION_SETUP_COMPLETED,
  ORGANIZATION_SETUP_FAILED,
  ORGANIZATION_SETUP_STARTED,
} from '../event-tracker';

const systemUser = {
  id: 11,
  email: 'owner@example.com',
} as any;

const tenant = {
  id: 22,
  organizationId: 'org-1',
} as any;

const createTracker = () => {
  const posthog = {
    getDistinctId: jest.fn((tenantId: number | undefined, userId: number) =>
      tenantId ? `tenant-${tenantId}-user-${userId}` : `user-${userId}`,
    ),
    trackEventForIdentity: jest.fn(),
  };
  const tracker = new OrganizationEventsTracker(posthog as any);

  return { tracker, posthog };
};

describe('OrganizationEventsTracker', () => {
  it('tracks the organization setup start with the setup metadata', () => {
    const { tracker, posthog } = createTracker();

    tracker.handleTrackSetupStartedEvent({
      tenant,
      systemUser,
      buildDTO: {
        name: 'Acme',
        baseCurrency: 'USD',
        fiscalYear: 'January',
        industry: 'Technology',
        location: 'US',
        timezone: 'America/New_York',
        language: 'en-US',
      },
    });

    expect(posthog.trackEventForIdentity).toHaveBeenCalledWith({
      distinctId: 'tenant-22-user-11',
      event: ORGANIZATION_SETUP_STARTED,
      properties: expect.objectContaining({
        userId: 11,
        tenantId: 22,
        organizationId: 'org-1',
        baseCurrency: 'USD',
        fiscalYear: 'January',
        industry: 'Technology',
        location: 'US',
        timezone: 'America/New_York',
        language: 'en-US',
      }),
    });
  });

  it('tracks the organization setup completion', () => {
    const { tracker, posthog } = createTracker();

    tracker.handleTrackSetupCompletedEvent({
      tenantId: 22,
      tenant,
      systemUser,
    });

    expect(posthog.trackEventForIdentity).toHaveBeenCalledWith({
      distinctId: 'tenant-22-user-11',
      event: ORGANIZATION_SETUP_COMPLETED,
      properties: expect.objectContaining({
        userId: 11,
        tenantId: 22,
        organizationId: 'org-1',
      }),
    });
  });

  it('tracks the organization setup failure', () => {
    const { tracker, posthog } = createTracker();

    tracker.handleTrackSetupFailedEvent({
      tenantId: 22,
      organizationId: 'org-1',
      userId: 11,
      errorName: 'Error',
    });

    expect(posthog.trackEventForIdentity).toHaveBeenCalledWith({
      distinctId: 'tenant-22-user-11',
      event: ORGANIZATION_SETUP_FAILED,
      properties: expect.objectContaining({
        userId: 11,
        tenantId: 22,
        organizationId: 'org-1',
        errorName: 'Error',
      }),
    });
  });
});
