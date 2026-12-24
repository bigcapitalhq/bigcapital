import { AsyncLocalStorage } from 'node:async_hooks';
import { RedisService } from '@liaoliaots/nestjs-redis';
import { Test } from '@nestjs/testing';
import { ClsService } from 'nestjs-cls';
import type { ClsStore } from 'nestjs-cls';
import { DashboardCacheService } from './DashboardCache.service';

describe('DashboardCacheService', () => {
  const cls = new ClsService<ClsStore & { organizationId: string }>(
    new AsyncLocalStorage(),
  );
  const values = new Map<string, string>();
  const redis = {
    status: 'ready',
    get: jest.fn(async (key: string) => values.get(key) ?? null),
    set: jest.fn(
      async (
        key: string,
        value: string,
        _expiry: string,
        _ttl: number,
        mode?: string,
      ) => {
        if (mode === 'NX' && values.has(key)) {
          return null;
        }
        values.set(key, value);
        return 'OK';
      },
    ),
    del: jest.fn(async (key: string) => Number(values.delete(key))),
  };
  let cache: DashboardCacheService;

  beforeEach(async () => {
    values.clear();
    jest.clearAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        DashboardCacheService,
        { provide: ClsService, useValue: cls },
        { provide: RedisService, useValue: { getOrNil: () => redis } },
      ],
    }).compile();
    cache = module.get(DashboardCacheService);
  });

  it('reuses a result only for the same organization and reporting dates', async () => {
    const february = 'cash-flow:2026-02-01:2026-02-28';
    const march = 'cash-flow:2026-03-01:2026-03-31';
    const loadFebruary = jest.fn().mockResolvedValue({ openingBalance: 50 });

    await cls.runWith({ organizationId: 'first' }, async () => {
      await cache.remember(february, loadFebruary);
      await expect(cache.remember(february, loadFebruary)).resolves.toEqual({
        openingBalance: 50,
      });
      await expect(
        cache.remember(march, async () => ({ openingBalance: 100 })),
      ).resolves.toEqual({ openingBalance: 100 });
    });
    await cls.runWith({ organizationId: 'second' }, async () => {
      await expect(
        cache.remember(february, async () => ({ openingBalance: 0 })),
      ).resolves.toEqual({ openingBalance: 0 });
    });

    expect(loadFebruary).toHaveBeenCalledTimes(1);
    expect(redis.set).toHaveBeenCalledWith(
      expect.any(String),
      JSON.stringify({ openingBalance: 50 }),
      'EX',
      60,
    );
  });

  it('shares a concurrent load for the same uncached report', async () => {
    const load = jest.fn().mockResolvedValue({ total: 125 });

    await cls.runWith({ organizationId: 'first' }, async () => {
      const results = await Promise.all([
        cache.remember('payables:2026-03-31', load),
        cache.remember('payables:2026-03-31', load),
      ]);
      expect(results).toEqual([{ total: 125 }, { total: 125 }]);
    });

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps a stale in-flight load from repopulating the cache after invalidation', async () => {
    const report = 'receivables:2026-03-31';
    let finishOldLoad: (result: { total: number }) => void;
    const oldValue = new Promise<{ total: number }>((resolve) => {
      finishOldLoad = resolve;
    });
    let markStarted: () => void;
    const loadStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    await cls.runWith({ organizationId: 'first' }, async () => {
      const oldRequest = cache.remember(report, () => {
        markStarted();
        return oldValue;
      });
      await loadStarted;
      await cache.invalidate();
      const loadNew = jest.fn().mockResolvedValue({ total: 200 });
      await expect(cache.remember(report, loadNew)).resolves.toEqual({
        total: 200,
      });

      finishOldLoad({ total: 100 });
      await oldRequest;

      await expect(cache.remember(report, loadNew)).resolves.toEqual({
        total: 200,
      });
      expect(loadNew).toHaveBeenCalledTimes(1);
    });
  });

  it('loads fresh data when the cache read fails', async () => {
    redis.get.mockRejectedValueOnce(new Error('Redis is unavailable'));
    const load = jest.fn().mockResolvedValue({ total: 75 });

    await cls.runWith({ organizationId: 'first' }, async () => {
      await expect(
        cache.remember('payables:2026-03-31', load),
      ).resolves.toEqual({ total: 75 });
    });

    expect(load).toHaveBeenCalledTimes(1);
  });
});
