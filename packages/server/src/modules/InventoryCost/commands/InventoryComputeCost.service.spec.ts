import type { RedisService } from '@liaoliaots/nestjs-redis';
import type { Queue } from 'bullmq';
import { ClsServiceManager } from 'nestjs-cls';
import type { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import { ComputeItemCostQueueJob } from '../types/InventoryCost.types';
import type { InventoryAverageCostMethodService } from './InventoryAverageCostMethod.service';
import { InventoryComputeCostService } from './InventoryComputeCost.service';

/**
 * Shares the same debounce store and queue across isolated organization contexts.
 */
function createScheduler() {
  const cls = ClsServiceManager.getClsService();
  const redis = new Map<string, string>();
  const remove = jest.fn();
  const queue = {
    add: jest.fn(),
    getJob: jest.fn().mockResolvedValue({
      getState: jest.fn().mockResolvedValue('delayed'),
      remove,
    }),
  };
  const service = new InventoryComputeCostService(
    {} as UnitOfWork,
    {} as InventoryAverageCostMethodService,
    cls,
    { getOrThrow: jest.fn().mockReturnValue(redis) } as unknown as RedisService,
    queue as unknown as Queue,
    jest.fn(),
    jest.fn(),
  );

  /**
   * Schedules a recalculation in a separate request context for each call.
   */
  function schedule(
    organizationId: string | undefined,
    itemId: number,
    userId = 1,
  ) {
    return cls.run(() => {
      cls.set('organizationId', organizationId);
      cls.set('userId', userId);
      return service.scheduleComputeItemCost(itemId, '2026-01-01');
    });
  }

  return { schedule, queue, remove, redis };
}

describe('Inventory cost recalculation scheduling', () => {
  it('keeps jobs for the same item ID in different organizations independent', async () => {
    const { schedule, queue, remove } = createScheduler();
    const first = await schedule('org-a', 7);
    await schedule('org-b', 7);

    expect(queue.getJob).not.toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledTimes(2);

    const replacement = await schedule('org-a', 7, 2);

    expect(queue.getJob).toHaveBeenCalledTimes(1);
    expect(queue.getJob).toHaveBeenCalledWith(first.jobId);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenLastCalledWith(
      ComputeItemCostQueueJob,
      expect.objectContaining({
        organizationId: 'org-a',
        itemId: 7,
        userId: 2,
      }),
      { jobId: replacement.jobId, delay: 10_000 },
    );
  });

  it('keeps different items in the same organization independent', async () => {
    const { schedule, queue } = createScheduler();
    await schedule('org-a', 7);
    await schedule('org-a', 8);

    expect(queue.getJob).not.toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledTimes(2);
  });

  it('rejects a missing organization before accessing Redis or the queue', async () => {
    const { schedule, queue, redis } = createScheduler();
    const get = jest.spyOn(redis, 'get');

    await expect(schedule(undefined, 7)).rejects.toThrow(/organization/i);

    expect(get).not.toHaveBeenCalled();
    expect(redis.size).toBe(0);
    expect(queue.add).not.toHaveBeenCalled();
  });
});
