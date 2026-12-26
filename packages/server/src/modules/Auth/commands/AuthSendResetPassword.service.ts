import * as crypto from 'crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  IAuthSendedResetPassword,
  IAuthSendingResetPassword,
} from '../Auth.interfaces';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PasswordReset } from '../models/PasswordReset';
import { PasswordResetRateLimiter } from '../PasswordResetRateLimiter';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { events } from '@/common/events/events';

@Injectable()
export class AuthSendResetPasswordService {
  /**
   * Uses shared request history to limit password reset emails.
   * @param {EventEmitter2} eventPublisher - Event emitter.
   * @param {typeof PasswordReset} resetPasswordModel - Password reset model.
   * @param {typeof SystemUser} systemUserModel - System user model.
   * @param {PasswordResetRateLimiter} rateLimiter - Per-email reset limits.
   */
  constructor(
    private readonly eventPublisher: EventEmitter2,

    @Inject(PasswordReset.name)
    private readonly resetPasswordModel: typeof PasswordReset,

    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    private readonly rateLimiter: PasswordResetRateLimiter,
  ) {}

  /**
   * Sends a reset link when the account exists and both email limits allow it.
   * @param {string} requestedEmail - Email address.
   */
  async sendResetPassword(requestedEmail: string): Promise<void> {
    const user = await this.systemUserModel
      .query()
      .findOne({ email: requestedEmail.trim() });

    // Keep the public response generic and preserve the current link on a retry.
    if (!user) return;

    const { email } = user;
    const allowed = await this.rateLimiter.recordRequestIfAllowed(email);
    if (!allowed) return;

    const token: string = crypto.randomBytes(32).toString('hex');

    // Triggers sending reset password event.
    await this.eventPublisher.emitAsync(events.auth.sendingResetPassword, {
      user,
      token,
    } as IAuthSendingResetPassword);

    // Delete all stored tokens of reset password that associate to the give email.
    await this.deletePasswordResetToken(email);

    // Creates a new password reset row with unique token.
    await this.resetPasswordModel.query().insert({ email, token });

    // Triggers sent reset password event.
    await this.eventPublisher.emitAsync(events.auth.sendResetPassword, {
      user,
      token,
    } as IAuthSendedResetPassword);
  }

  /**
   * Deletes the password reset token by the given email.
   * @param {string} email
   * @returns {Promise}
   */
  private async deletePasswordResetToken(email: string) {
    return this.resetPasswordModel.query().where('email', email).delete();
  }
}
