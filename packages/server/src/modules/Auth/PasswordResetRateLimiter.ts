import { createHash } from 'node:crypto';
import { RedisService } from '@liaoliaots/nestjs-redis';
import { Injectable } from '@nestjs/common';

const RESET_COOLDOWN_MS = 60_000;
const MAX_REQUESTS_PER_HOUR = 5;
const HOUR_MS = 60 * 60_000;

@Injectable()
export class PasswordResetRateLimiter {
  /**
   * Shares reset request history across all API instances.
   */
  constructor(private readonly redis: RedisService) {}

  /**
   * Counts an allowed request and returns false if the cooldown or hourly limit blocks it.
   */
  async recordRequestIfAllowed(email: string): Promise<boolean> {
    const recorded = await this.redis
      .getOrThrow()
      .eval(CHECK_AND_RECORD_PASSWORD_RESET_LUA, 1, this.historyKey(email));
    return recorded === 1;
  }

  /**
   * Groups requests by normalized address without exposing the email in Redis keys.
   */
  private historyKey(email: string): string {
    const digest = createHash('sha256')
      .update(email.trim().toLowerCase())
      .digest('hex');
    return `auth:password-reset:${digest}`;
  }
}

// Use one Redis clock and an atomic check so concurrent API replicas share the
// same rolling window. Only accepted requests count or extend the key's lifetime.
const CHECK_AND_RECORD_PASSWORD_RESET_LUA = `
  local history = KEYS[1]
  local time = redis.call('TIME')
  local nowMs = time[1] * 1000 + math.floor(time[2] / 1000)

  -- Each entry's score is the time an accepted request arrived, in milliseconds.
  redis.call('ZREMRANGEBYSCORE', history, '-inf', nowMs - ${HOUR_MS})
  local requestsThisHour = redis.call('ZCARD', history)
  if requestsThisHour >= ${MAX_REQUESTS_PER_HOUR} then
    return 0
  end

  -- Redis returns the latest entry as a pair of member and timestamp.
  local latest = redis.call('ZREVRANGE', history, 0, 0, 'WITHSCORES')
  local lastRequestMs = tonumber(latest[2])
  if lastRequestMs and nowMs - lastRequestMs < ${RESET_COOLDOWN_MS} then
    return 0
  end

  redis.call('ZADD', history, nowMs, nowMs)
  redis.call('PEXPIRE', history, ${HOUR_MS})
  return 1
`;
