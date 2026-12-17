import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import {
  IAuthResetedPasswordEventPayload,
  IAuthSendedResetPassword,
  IAuthSignedInEventPayload,
  IAuthSignedUpEventPayload,
  IAuthSignUpVerifiedEventPayload,
  ISignUpConfigmResendedEventPayload,
} from '../../Auth/Auth.interfaces';
import { EventTrackerService } from '../EventTracker.service';
import {
  AUTH_RESET_PASSWORD,
  AUTH_RESET_PASSWORD_REQUESTED,
  AUTH_SIGNED_IN,
  AUTH_SIGNED_UP,
  AUTH_SIGNUP_CONFIRMED,
  AUTH_SIGNUP_CONFIRMATION_RESENT,
} from '../event-tracker';

@Injectable()
export class AuthenticationEventsTracker {
  constructor(public readonly posthog: EventTrackerService) {}

  /**
   * Tracks the sign-up event for both email and Google sign-ups.
   */
  @OnEvent(events.auth.signUp)
  public handleTrackSignUpEvent({ user, tenant }: IAuthSignedUpEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(tenant.id, user.id),
      event: AUTH_SIGNED_UP,
      properties: {
        userId: user.id,
        tenantId: tenant.id,
        organizationId: tenant.organizationId,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        provider: user.googleId ? 'google' : 'email',
      },
    });
  }

  /**
   * Tracks the email confirmation of a signed-up user.
   */
  @OnEvent(events.auth.signUpConfirmed)
  public handleTrackSignUpConfirmedEvent({
    user,
    email,
  }: IAuthSignUpVerifiedEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(user.tenantId, user.id),
      event: AUTH_SIGNUP_CONFIRMED,
      properties: {
        userId: user.id,
        tenantId: user.tenantId,
        email,
      },
    });
  }

  /**
   * Tracks re-sending the signup confirmation email.
   */
  @OnEvent(events.auth.signUpConfirmResended)
  public handleTrackSignUpConfirmationResentEvent({
    user,
  }: ISignUpConfigmResendedEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(user.tenantId, user.id),
      event: AUTH_SIGNUP_CONFIRMATION_RESENT,
      properties: {
        userId: user.id,
        tenantId: user.tenantId,
        email: user.email,
      },
    });
  }

  /**
   * Tracks the authentication method and email verification status at sign-in.
   */
  @OnEvent(events.auth.signIn)
  public handleTrackSignInEvent({
    user,
    tenant,
    method,
  }: IAuthSignedInEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(tenant.id, user.id),
      event: AUTH_SIGNED_IN,
      properties: {
        userId: user.id,
        tenantId: tenant.id,
        organizationId: tenant.organizationId,
        method,
        verified: Boolean(user.verified),
      },
    });
  }

  /**
   * Tracks a password reset request.
   */
  @OnEvent(events.auth.sendResetPassword)
  public handleTrackResetPasswordRequestedEvent({
    user,
  }: IAuthSendedResetPassword) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(user.tenantId, user.id),
      event: AUTH_RESET_PASSWORD_REQUESTED,
      properties: {
        userId: user.id,
        tenantId: user.tenantId,
        email: user.email,
      },
    });
  }

  /**
   * Tracks a completed password reset.
   */
  @OnEvent(events.auth.resetPassword)
  public handleTrackResetPasswordEvent({
    user,
  }: IAuthResetedPasswordEventPayload) {
    this.posthog.trackEventForIdentity({
      distinctId: this.posthog.getDistinctId(user.tenantId, user.id),
      event: AUTH_RESET_PASSWORD,
      properties: {
        userId: user.id,
        tenantId: user.tenantId,
        email: user.email,
      },
    });
  }
}
