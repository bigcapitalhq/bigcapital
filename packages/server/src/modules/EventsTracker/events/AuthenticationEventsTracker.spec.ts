import { AuthenticationEventsTracker } from './AuthenticationEventsTracker';
import {
  AUTH_RESET_PASSWORD,
  AUTH_RESET_PASSWORD_REQUESTED,
  AUTH_SIGNED_IN,
  AUTH_SIGNED_UP,
} from '../event-tracker';

const user = {
  id: 11,
  tenantId: 22,
  email: 'owner@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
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
  const tracker = new AuthenticationEventsTracker(posthog as any);

  return { tracker, posthog };
};

describe('AuthenticationEventsTracker', () => {
  it('tracks an email sign-up with the tenant/user identity', () => {
    const { tracker, posthog } = createTracker();

    tracker.handleTrackSignUpEvent({
      user,
      tenant,
      signupDTO: {} as any,
    });

    expect(posthog.trackEventForIdentity).toHaveBeenCalledWith({
      distinctId: 'tenant-22-user-11',
      event: AUTH_SIGNED_UP,
      properties: expect.objectContaining({
        userId: 11,
        tenantId: 22,
        organizationId: 'org-1',
        email: 'owner@example.com',
        firstName: 'Ada',
        lastName: 'Lovelace',
        provider: 'email',
      }),
    });
  });

  it('tracks a Google sign-up with the Google provider', () => {
    const { tracker, posthog } = createTracker();

    tracker.handleTrackSignUpEvent({
      user: { ...user, googleId: 'google-1' },
      tenant,
      signupDTO: {} as any,
    });

    expect(posthog.trackEventForIdentity).toHaveBeenCalledWith(
      expect.objectContaining({
        properties: expect.objectContaining({ provider: 'google' }),
      }),
    );
  });

  it.each([
    { method: 'password', verified: false, expected: false },
    { method: 'password', verified: 0, expected: false },
    { method: 'password', verified: 1, expected: true },
    { method: 'passkey', verified: 1, expected: true },
    { method: 'google', verified: true, expected: true },
  ] as const)(
    'tracks $method sign-in with verified=$expected for a stored value of $verified',
    /** Checks that both boolean and numeric verification flags reach PostHog as booleans. */
    ({ method, verified, expected }) => {
      const { tracker, posthog } = createTracker();

      tracker.handleTrackSignInEvent({
        user: { ...user, verified },
        tenant,
        method,
      });

      expect(posthog.trackEventForIdentity).toHaveBeenCalledWith({
        distinctId: 'tenant-22-user-11',
        event: AUTH_SIGNED_IN,
        properties: expect.objectContaining({
          userId: 11,
          tenantId: 22,
          organizationId: 'org-1',
          method,
          verified: expected,
        }),
      });
    },
  );

  it('tracks password reset requests and completions', () => {
    const { tracker, posthog } = createTracker();

    tracker.handleTrackResetPasswordRequestedEvent({ user, token: 'token' });
    tracker.handleTrackResetPasswordEvent({
      user,
      token: 'token',
      password: 'secret',
    });

    expect(posthog.trackEventForIdentity).toHaveBeenNthCalledWith(1, {
      distinctId: 'tenant-22-user-11',
      event: AUTH_RESET_PASSWORD_REQUESTED,
      properties: expect.objectContaining({ userId: 11, tenantId: 22 }),
    });
    expect(posthog.trackEventForIdentity).toHaveBeenNthCalledWith(2, {
      distinctId: 'tenant-22-user-11',
      event: AUTH_RESET_PASSWORD,
      properties: expect.objectContaining({ userId: 11, tenantId: 22 }),
    });
  });
});
