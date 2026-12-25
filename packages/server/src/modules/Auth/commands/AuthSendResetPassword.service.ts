import * as crypto from 'crypto';
import { RedisService } from '@liaoliaots/nestjs-redis';
import { Inject, Injectable } from '@nestjs/common';
import {
  IAuthSendedResetPassword,
  IAuthSendingResetPassword,
} from '../Auth.interfaces';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PasswordReset } from '../models/PasswordReset';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { events } from '@/common/events/events';

// Use one Redis clock and an atomic check so concurrent API replicas share the
// same rolling window. Only accepted requests count or extend the key's lifetime.
const reserveResetRequest = `
  local key = KEYS[1]
  local cooldown = 60 * 1000
  local hour = 60 * 60 * 1000
  local limit = 5
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  redis.call('ZREMRANGEBYSCORE', key, '-inf', now - hour)
  if redis.call('ZCARD', key) >= limit or
     redis.call('ZCOUNT', key, '(' .. (now - cooldown), '+inf') > 0 then
    return 0
  end

  redis.call('ZADD', key, now, now)
  redis.call('PEXPIRE', key, hour)
  return 1
`;

@Injectable()
export class AuthSendResetPasswordService {
  /**
   * Uses shared request history to limit password reset emails.
   * @param {EventEmitter2} eventPublisher - Event emitter.
   * @param {typeof PasswordReset} resetPasswordModel - Password reset model.
   * @param {typeof SystemUser} systemUserModel - System user model.
   * @param {RedisService} redis - Shared reset request history.
   */
  constructor(
    private readonly eventPublisher: EventEmitter2,

    @Inject(PasswordReset.name)
    private readonly resetPasswordModel: typeof PasswordReset,

    @Inject(SystemUser.name)
    private readonly systemUserModel: typeof SystemUser,

    private readonly redis: RedisService,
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
    if (!user || !(await this.reserveRequest(user.email))) return;

    const { email } = user;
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

  /** Reserves a send against the stored address without exposing it in Redis keys. */
  private async reserveRequest(email: string): Promise<boolean> {
    const digest = crypto
      .createHash('sha256')
      .update(email.trim().toLowerCase())
      .digest('hex');
    const accepted = await this.redis
      .getOrThrow()
      .eval(reserveResetRequest, 1, `auth:password-reset:${digest}`);
    return accepted === 1;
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
