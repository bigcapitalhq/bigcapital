import { randomUUID } from 'node:crypto';
import { RedisService } from '@liaoliaots/nestjs-redis';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Redis } from 'ioredis';
import { ClsService } from 'nestjs-cls';
import { events } from '@/common/events/events';

const resultTtlSeconds = 60;
const revisionTtlSeconds = 60 * 60;

@Injectable()
export class DashboardCacheService {
  private readonly logger = new Logger(DashboardCacheService.name);
  private readonly inFlight = new Map<string, Promise<object>>();

  constructor(
    private readonly redisService: RedisService,
    private readonly cls: ClsService,
  ) {}

  async remember<T extends object>(
    report: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const namespace = this.getTenantNamespace();
    const redis = this.redisService.getOrNil();
    if (!namespace || redis?.status !== 'ready') {
      return load();
    }

    let key: string | undefined;
    try {
      const revision = await this.getRevision(redis, `${namespace}:revision`);
      if (revision) {
        key = `${namespace}:${revision}:${report}`;
        const cached = await redis.get(key);
        if (cached !== null) {
          return JSON.parse(cached) as T;
        }
      }
    } catch {
      this.logger.warn('Could not read the dashboard cache');
      return load();
    }
    if (!key) {
      return load();
    }

    const existing = this.inFlight.get(key);
    if (existing) {
      return existing as Promise<T>;
    }

    const pending = load().then(async (result) => {
      try {
        await redis.set(key, JSON.stringify(result), 'EX', resultTtlSeconds);
      } catch {
        this.logger.warn('Could not write the dashboard cache');
      }
      return result;
    });
    this.inFlight.set(key, pending);
    try {
      return await pending;
    } finally {
      this.inFlight.delete(key);
    }
  }

  @OnEvent(events.ledger.onChanged)
  @OnEvent(events.organization.metadataUpdated)
  @OnEvent(events.settings.accountingBasisUpdated)
  async invalidate(): Promise<void> {
    const namespace = this.getTenantNamespace();
    const redis = this.redisService.getOrNil();
    if (!namespace || redis?.status !== 'ready') {
      return;
    }

    try {
      // In-flight loads can finish storing their results under the previous revision.
      await redis.del(`${namespace}:revision`);
    } catch {
      this.logger.warn('Could not invalidate the dashboard cache');
    }
  }

  private async getRevision(redis: Redis, key: string) {
    const current = await redis.get(key);
    if (current) {
      return current;
    }

    const revision = randomUUID();
    const created = await redis.set(
      key,
      revision,
      'EX',
      revisionTtlSeconds,
      'NX',
    );
    return created ? revision : redis.get(key);
  }

  private getTenantNamespace() {
    const organizationId = this.cls.get<string>('organizationId');
    return organizationId
      ? `dashboard:v1:${encodeURIComponent(organizationId)}`
      : undefined;
  }
}
