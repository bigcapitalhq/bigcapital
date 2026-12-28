import { createHash, randomUUID } from 'node:crypto';
import { faker } from '@faker-js/faker';
import { RedisService } from '@liaoliaots/nestjs-redis';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import request = require('supertest');
import { SendResetPasswordMailQueue } from '@/modules/Auth/Auth.constants';
import { PasswordReset } from '@/modules/Auth/models/PasswordReset';
import { SystemUser } from '@/modules/System/models/SystemUser';
import { app } from './init-app-test';

/**
 * Submits a reset request and checks the public response for every outcome.
 */
function requestReset(email: string) {
  return request(app.getHttpServer())
    .post('/auth/send_reset_password')
    .send({ email })
    .expect(201);
}

/** Exercises password reset throttling with real Redis and isolated system users. */
describe('Password reset requests', () => {
  const email = `reset-${randomUUID()}@example.com`;
  const otherEmail = `reset-${randomUUID()}@example.com`;
  let enqueue: jest.SpyInstance;

  /**
   * Locates the expiring history without storing an address in a Redis key.
   */
  function historyKey(address: string): string {
    return (
      'auth:password-reset:' +
      createHash('sha256').update(address).digest('hex')
    );
  }

  /** Intercepts outgoing messages and creates two independent recipients. */
  beforeEach(async () => {
    const queue = app.get<Queue>(getQueueToken(SendResetPasswordMailQueue));
    enqueue = jest.spyOn(queue, 'add').mockResolvedValue(undefined);
    await SystemUser.query().insert({ email });
    await SystemUser.query().insert({ email: otherEmail });
  });

  /** Removes only the accounts, tokens and rate limits created by this suite. */
  afterEach(async () => {
    enqueue.mockRestore();
    await PasswordReset.query().whereIn('email', [email, otherEmail]).delete();
    await SystemUser.query().whereIn('email', [email, otherEmail]).delete();
    await app
      .get(RedisService)
      .getOrThrow()
      .del(historyKey(email), historyKey(otherEmail));
  });

  /** Checks that only one concurrent request can issue a link for the same inbox. */
  it('preserves the first link during cooldown and allows other addresses', async () => {
    const unknown = await requestReset(`missing-${randomUUID()}@example.com`);
    const [first, second] = await Promise.all([
      requestReset(email),
      requestReset(email.toUpperCase()),
    ]);
    expect(first.text).toBe(unknown.text);
    expect(second.text).toBe(unknown.text);
    expect(enqueue).toHaveBeenCalledTimes(1);
    const link = await PasswordReset.query().findOne({ email });
    expect(link.token).toEqual(expect.any(String));

    await requestReset(email);
    expect(await PasswordReset.query().findOne({ email })).toEqual(link);
    await requestReset(otherEmail);
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(
      await PasswordReset.query().findOne({ email: otherEmail }),
    ).toBeDefined();
  });

  /** Checks that an early retry neither uses a slot nor restarts the minute. */
  it('allows a new link after 60 seconds from the last accepted request', async () => {
    const redis = app.get(RedisService).getOrThrow();
    const key = historyKey(email);
    await requestReset(email);
    const [first] = await redis.zrange(key, 0, 0);
    await redis.zincrby(key, -50_000, first);
    await requestReset(email);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(await redis.zcard(key)).toBe(1);

    await redis.zincrby(key, -10_000, first);
    await requestReset(email);
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(await redis.zcard(key)).toBe(2);
  });

  /** Advances request ages in Redis without sleeping or changing the application clock. */
  it('allows five requests in a rolling hour and frees one slot when the oldest expires', async () => {
    const redis = app.get(RedisService).getOrThrow();
    const key = historyKey(email);
    const minute = 60_000;
    const [seconds] = await redis.time();
    const now = Number(seconds) * 1000;
    for (const age of [59, 40, 20, 10]) {
      await redis.zadd(key, now - age * minute, String(age));
    }
    await requestReset(email);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(await redis.zcard(key)).toBe(5);
    expect(await redis.pttl(key)).toBeGreaterThan(59 * minute);

    const [latest] = await redis.zrevrange(key, 0, 0);
    await redis.zincrby(key, -minute, latest);
    const link = await PasswordReset.query().findOne({ email });
    await requestReset(email);
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(await PasswordReset.query().findOne({ email })).toEqual(link);

    await redis.zadd(key, now - 60 * minute, '59');
    await requestReset(email);
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(await redis.zcard(key)).toBe(5);
  });
});

describe('Authentication (e2e)', () => {
  beforeAll(async () => {});

  it('should signup success', () => {
    return request(app.getHttpServer())
      .post('/auth/signup')
      .send({
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
        email: faker.internet.email(),
        password: '1231231230',
      })
      .expect(201);
  });

  it('should signin success', () => {
    const signupBody = {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      email: faker.internet.email(),
      password: '1231231230',
    };
    const _response = request(app.getHttpServer())
      .post('/auth/signup')
      .send(signupBody);

    request(app.getHttpServer())
      .post('/auth/signin')
      .send({
        email: signupBody.email,
        password: signupBody.password,
      })
      .expect(201);
  });
});
