import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  WORKFLOW_EVENT,
  type WorkflowPayload,
} from '@/modules/EventsTracker/workflow-events';
import { DelayedError, type Job, type Queue } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { Features } from '@/common/types/Features';
import type { TenantConnectionFactory } from '@/modules/Analytics/services/TenantConnectionFactory';
import type { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import type { FeaturesManager } from '@/modules/Features/FeaturesManager';
import type { SalesChannelsApplication } from '@/modules/SalesChannels/SalesChannelsApplication.service';
import type { TenantModel } from '@/modules/System/models/TenantModel';
import { TENANCY_DB_CONNECTION } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { ChannelConnectorRegistry } from '../../ChannelConnectorRegistry';
import { testConnector } from '../../../../../../test/_utils/testConnector';
import { ChannelAutoPostProcessor } from '../../shared/processors/ChannelAutoPost.processor';
import { ChannelJobContext } from '../../shared/processors/ChannelJobContext.service';
import { ChannelSyncProcessor } from '../../shared/processors/ChannelSync.processor';
import { ChannelAutoPostQueue } from '../../shared/queues/ChannelAutoPostQueue.service';
import { ChannelSyncQueue } from '../../shared/queues/ChannelSyncQueue.service';
import type { ChannelSyncService } from '../../shared/sync/ChannelSync.service';
import { WooCommerceAnalyticsService } from '../services/WooCommerceAnalytics.service';
import { WooCommerceAutoPostProcessor } from './WooCommerceAutoPost.processor';
import { WooCommerceSyncProcessor } from './WooCommerceSync.processor';
import {
  FIND_READY_JOB,
  POST_ORDER_JOB,
  WooCommerceAutoPostQueue,
  type WooCommerceAutoPostJob,
} from '../queues/WooCommerceAutoPostQueue.service';
import {
  DISPATCH_JOB,
  SCAN_JOB,
  STOCK_JOB,
  SYNC_JOB,
  WooCommerceSyncQueue,
  type WooCommerceSyncJob,
} from '../queues/WooCommerceSyncQueue.service';

const change = { orderId: '83', marker: 'a'.repeat(64) };
const scan = { name: SCAN_JOB, data: {} } as Job<WooCommerceSyncJob>;
const sync = {
  name: SYNC_JOB,
  data: { organizationId: 'shop', channelId: 1, change },
  attemptsMade: 0,
  opts: { attempts: 3 },
} as Job<WooCommerceSyncJob>;

/**
 * Uses the real CLS store and job builder without contacting a live queue or database.
 */
function fixture() {
  const bull = { upsertJobScheduler: jest.fn(), add: jest.fn() };
  const queue = new WooCommerceSyncQueue(bull as unknown as Queue);
  const cls = new ClsService(new AsyncLocalStorage());
  jest.spyOn(cls, 'resolveProxyProviders').mockResolvedValue(undefined);
  const tenant = {
    id: 22,
    isReady: true,
    isActive: true,
    organizationId: 'shop',
  };
  const query = {
    select: jest.fn().mockReturnThis(),
    whereNotNull: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue([tenant, { isActive: false }]),
    findOne: jest.fn().mockResolvedValue(tenant),
  };
  const db = { destroy: jest.fn() };
  const createTenantKnex = jest.fn().mockReturnValue(db);
  const hasAccess = jest.fn().mockReturnValue(true);
  const accessible = jest.fn().mockResolvedValue(true);
  const dispatch = jest.fn();
  const syncStore = jest.fn();
  const syncStock = jest.fn();
  const emitter = new EventEmitter2();
  const capture = jest.fn();
  emitter.on(
    WORKFLOW_EVENT,
    /** Check analytics while still inside the verified worker context. */
    (payload: WorkflowPayload) =>
      capture(cls.get('tenantId'), cls.get('userId'), payload),
  );
  const connector = testConnector('woocommerce');
  const other = testConnector('orders-only');
  const registry = new ChannelConnectorRegistry([
    { feature: Features.WORKSPACES, connector: other },
    {
      feature: Features.WOOCOMMERCE,
      connector: {
        ...connector,
        capabilities: {
          ...connector.capabilities,
          webhooks: true,
          automaticPosting: true,
          stockSync: true,
        },
        stock: { sync: syncStock },
        analytics: new WooCommerceAnalyticsService(emitter),
        requestStockSync: jest.fn(),
        requestAutoPost: jest.fn(),
      },
    },
  ]);
  const tenants = {
    query: jest.fn().mockReturnValue(query),
  } as unknown as typeof TenantModel;
  const license = { hasAccess } as unknown as EnterpriseLicenseService;
  const context = new ChannelJobContext(
    tenants,
    license,
    { createTenantKnex } as unknown as TenantConnectionFactory,
    cls,
    { accessible } as unknown as FeaturesManager,
    registry,
  );
  const syncProcessor = new ChannelSyncProcessor(tenants, license, context, {
    sync: syncStore,
    dispatch,
  } as unknown as ChannelSyncService);
  const processor = new WooCommerceSyncProcessor(queue, syncProcessor);
  return {
    context,
    connector: registry.require(queue.provider).connector,
    other,
    dispatch,
    syncProcessor,
    bull,
    queue,
    cls,
    tenant,
    query,
    db,
    createTenantKnex,
    hasAccess,
    accessible,
    syncStore,
    syncStock,
    capture,
    processor,
  };
}

/** Verifies stock jobs never carry item quantities or invoke order processing. */
it('serializes stock updates per connection and yields between batches', async () => {
  const { queue, bull, processor, syncStock, syncStore, db, capture } =
    fixture();
  await queue.enqueueStock('shop', 1);
  expect(bull.add).toHaveBeenCalledWith(
    STOCK_JOB,
    { organizationId: 'shop', channelId: 1 },
    expect.objectContaining({ jobId: 'stock-shop-1' }),
  );
  const job = {
    ...sync,
    name: STOCK_JOB,
    data: { organizationId: 'shop', channelId: 1 },
    token: 'active',
    moveToDelayed: jest.fn(),
  } as unknown as Job<WooCommerceSyncJob>;
  syncStock.mockResolvedValueOnce('more').mockResolvedValueOnce('completed');
  await expect(processor.process(job)).rejects.toBeInstanceOf(DelayedError);
  expect(capture).not.toHaveBeenCalled();
  expect(job.moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'active');
  await processor.process(job);
  expect(job.moveToDelayed).toHaveBeenCalledTimes(1);
  expect(syncStock).toHaveBeenCalledTimes(2);
  expect(syncStore).not.toHaveBeenCalled();
  expect(db.destroy).toHaveBeenCalledTimes(2);
  expect(capture.mock.calls).toEqual([
    [
      22,
      undefined,
      {
        event: 'WooCommerce sync completed',
        properties: { source: 'worker', syncType: 'stock' },
      },
    ],
  ]);
});

/** Covers the same scheduler identity on restart and an isolated test application bootstrap. */
it('registers one quarter-hour schedule across server starts', async () => {
  const { bull, queue } = fixture();
  await queue.onApplicationBootstrap();
  expect(bull.upsertJobScheduler).not.toHaveBeenCalled();
  await queue.registerScan();
  expect(bull.upsertJobScheduler).toHaveBeenCalledWith(
    'scan',
    { pattern: '*/15 * * * *', tz: 'UTC' },
    expect.objectContaining({ name: 'scan' }),
  );
});

/** Continue a historical import without waiting for the next scheduled scan. */
it('yields between order batches while retaining the unique connection job', async () => {
  const { processor, syncStore, syncStock, db, capture } = fixture();
  const job = {
    ...sync,
    data: { organizationId: 'shop', channelId: 1 },
    token: 'active',
    moveToDelayed: jest.fn(),
  } as unknown as Job<WooCommerceSyncJob>;
  syncStore.mockResolvedValueOnce('more').mockResolvedValueOnce('completed');
  await expect(processor.process(job)).rejects.toBeInstanceOf(DelayedError);
  expect(capture).not.toHaveBeenCalled();
  expect(job.moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'active');
  await processor.process(job);
  expect(job.moveToDelayed).toHaveBeenCalledTimes(1);
  expect(syncStore).toHaveBeenCalledTimes(2);
  expect(syncStock).not.toHaveBeenCalled();
  expect(db.destroy).toHaveBeenCalledTimes(2);
  expect(capture.mock.calls).toEqual([
    [
      22,
      undefined,
      {
        event: 'WooCommerce sync completed',
        properties: { source: 'worker', syncType: 'orders' },
      },
    ],
  ]);
});

/** Missing credentials, ignored deliveries and transient errors must not inflate totals. */
it('reports only terminal failures and keeps webhook identifiers private', async () => {
  const { processor, syncStore, capture } = fixture();
  syncStore
    .mockResolvedValueOnce('skipped')
    .mockRejectedValue(new Error('private'));
  await processor.process(sync);
  await expect(processor.process(sync)).rejects.toThrow();
  expect(capture).not.toHaveBeenCalled();
  await expect(
    processor.process({ ...sync, attemptsMade: 2 } as Job<WooCommerceSyncJob>),
  ).rejects.toThrow();
  expect(capture.mock.calls).toEqual([
    [
      22,
      undefined,
      {
        event: 'WooCommerce sync failed',
        properties: { source: 'webhook', syncType: 'orders' },
      },
    ],
  ]);
});

/** Restricts queue payloads to identifiers and separates events from routine polling. */
it('deduplicates by tenant and delivery while retaining distinct updates to an order', async () => {
  const { queue, bull } = fixture();
  const event = { ...change, credentials: 'hidden' };
  await queue.enqueueTenant('shop');
  await queue.enqueueStore('shop', 1, event);
  await queue.enqueueStore('shop', 1, event);
  await queue.enqueueStore('shop', 1, { ...change, marker: 'b'.repeat(64) });
  await queue.enqueueStore('other', 1, event);
  await queue.enqueueStore('shop', 2, event);
  await queue.enqueueStore('shop', 1);
  await queue.enqueueStore('shop', 2);
  await queue.enqueueStock('shop', 1);
  await queue.enqueueStock('shop', 2);
  const jobs = bull.add.mock.calls;
  expect(jobs[1][1]).toEqual({ organizationId: 'shop', channelId: 1, change });
  expect(jobs[1][2].jobId).toEqual(jobs[2][2].jobId);
  expect(
    new Set(
      jobs.map(
        /**
         * Count distinct job identities, including the independent scheduled job.
         */
        ([, , options]) => options.jobId,
      ),
    ).size,
  ).toBe(9);
  expect(JSON.stringify(jobs)).not.toContain('hidden');
});

/** Ensures the installation license is rechecked for both scheduled and immediate jobs. */
it('fans out only for licensed, active and ready workspaces', async () => {
  const { bull, hasAccess, query, processor } = fixture();
  hasAccess.mockReturnValue(false);
  await processor.process(scan);
  await processor.process(sync);
  expect(query.select).not.toHaveBeenCalled();
  expect(query.findOne).not.toHaveBeenCalled();
  hasAccess.mockReturnValue(true);
  await processor.process(scan);
  expect(query.whereNotNull).toHaveBeenCalledWith('initializedAt');
  expect(query.whereNotNull).toHaveBeenCalledWith('seededAt');
  expect(bull.add).toHaveBeenCalledTimes(1);
  expect(bull.add).toHaveBeenCalledWith(
    DISPATCH_JOB,
    { organizationId: 'shop' },
    expect.objectContaining({
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    }),
  );
});

/** Verifies both system-level tenant checks and the workspace feature before contacting the store. */
it('skips inactive, incomplete or disabled workspaces after dispatch', async () => {
  const { processor, tenant, createTenantKnex, accessible, syncStore, db } =
    fixture();
  tenant.isActive = false;
  await processor.process(sync);
  tenant.isActive = true;
  tenant.isReady = false;
  await processor.process(sync);
  expect(createTenantKnex).not.toHaveBeenCalled();
  tenant.isReady = true;
  accessible.mockResolvedValue(false);
  await processor.process(sync);
  expect(accessible).toHaveBeenCalledWith(Features.WOOCOMMERCE);
  expect(syncStore).not.toHaveBeenCalled();
  expect(db.destroy).toHaveBeenCalledTimes(1);
});

/** Verifies request state cannot leak into worker jobs or be altered by them. */
it('scopes the tenant connection and settings to the job with no user identity', async () => {
  const { processor, connector, cls, query, syncStore, db, createTenantKnex } =
    fixture();
  syncStore.mockImplementation(
    /**
     * Inspect the application context used by both remote reads and database writes.
     */
    async () => {
      expect(cls.get('userId')).toBeUndefined();
      expect(cls.get('tenantId')).toBe(22);
      expect(cls.get('systemActorTenantId')).toBe(22);
      expect(cls.get('organizationId')).toBe('shop');
      expect(cls.getProxy(TENANCY_DB_CONNECTION)()).toBe(db);
      expect(cls.resolveProxyProviders).toHaveBeenCalledWith();
    },
  );
  await cls.runWith(
    {},
    /**
     * Simulate an outer request for a different organization.
     */
    async () => {
      cls.set('organizationId', 'unrelated');
      cls.set('userId', 42);
      await processor.process(sync);
      expect(cls.get('organizationId')).toBe('unrelated');
      expect(cls.get('tenantId')).toBeUndefined();
      expect(cls.get('userId')).toBe(42);
      expect(cls.getProxy(TENANCY_DB_CONNECTION)).toBeUndefined();
    },
  );
  expect(query.findOne).toHaveBeenCalledWith({ organizationId: 'shop' });
  expect(createTenantKnex).toHaveBeenCalledWith('shop');
  expect(syncStore).toHaveBeenCalledWith(connector, 1, change);
  expect(db.destroy).toHaveBeenCalledTimes(1);
});

/** Verifies that an upstream exception triggers a safe BullMQ retry and releases the pool. */
it('never stores provider errors or secret material in failed jobs', async () => {
  const { processor, syncStore, db } = fixture();
  syncStore.mockRejectedValue(new Error('private response'));
  await expect(processor.process(sync)).rejects.toThrow(
    /^WooCommerce order sync failed\.$/,
  );
  expect(db.destroy).toHaveBeenCalledTimes(1);
});

/** Only trusted queue bindings may select the connector and its feature. */
it('dispatches and authorizes each provider independently of the payload', async () => {
  const {
    processor,
    syncProcessor,
    queue,
    dispatch,
    connector,
    other,
    accessible,
    syncStore,
    syncStock,
  } = fixture();
  const data = { organizationId: 'shop', provider: other.provider };
  const job = { name: DISPATCH_JOB, data } as Job<typeof data>;
  await processor.process(job);
  expect(dispatch).toHaveBeenCalledWith(connector, queue);
  expect(accessible).toHaveBeenLastCalledWith(Features.WOOCOMMERCE);

  const otherQueue = new ChannelSyncQueue(
    {} as Queue,
    other.provider,
    other.rules.name,
    true,
  );
  await syncProcessor.process(otherQueue, job);
  expect(dispatch).toHaveBeenLastCalledWith(other, otherQueue);
  expect(accessible).toHaveBeenLastCalledWith(Features.WORKSPACES);

  await syncProcessor.process(otherQueue, sync);
  await syncProcessor.process(otherQueue, {
    ...sync,
    name: STOCK_JOB,
  } as Job<WooCommerceSyncJob>);
  expect(syncStore).not.toHaveBeenCalled();
  expect(syncStock).not.toHaveBeenCalled();
  await syncProcessor.process(otherQueue, {
    ...sync,
    data: { organizationId: 'shop', channelId: 1 },
  } as Job<WooCommerceSyncJob>);
  expect(syncStore).toHaveBeenCalledWith(other, 1, undefined);
});

/** Resolve both discovery and posting under the queue's own tenant feature on each delivery. */
it('only posts ready revisions on the authorized posting queue and sanitizes failures', async () => {
  const { context, connector, other, accessible, db } = fixture();
  const ready = [{ id: 4, revision: 'abc' }];
  const findReady = jest.fn().mockResolvedValue(ready);
  const postAutomatically = jest.fn();
  const processor = new ChannelAutoPostProcessor(context, {
    findReady,
    postAutomatically,
  } as unknown as SalesChannelsApplication);
  const bull = { addBulk: jest.fn() };
  const queue = new WooCommerceAutoPostQueue(bull as unknown as Queue);
  const worker = new WooCommerceAutoPostProcessor(queue, processor);
  const otherQueue = new ChannelAutoPostQueue(
    {} as Queue,
    other.provider,
    other.rules.name,
  );
  const selection = { orderId: '83' };
  const data = { organizationId: 'shop', channelId: 1 };
  const discover = {
    name: FIND_READY_JOB,
    data: { ...data, selection },
  } as Job<WooCommerceAutoPostJob>;
  await processor.process(otherQueue, discover);
  expect(accessible).toHaveBeenLastCalledWith(Features.WORKSPACES);
  expect(findReady).not.toHaveBeenCalled();
  await worker.process(discover);
  expect(findReady).toHaveBeenCalledWith(1, connector, selection);
  const [[jobs]] = bull.addBulk.mock.calls;
  const [post] = jobs;
  expect(post.name).toBe(POST_ORDER_JOB);
  accessible.mockResolvedValueOnce(false);
  await worker.process(post);
  expect(postAutomatically).not.toHaveBeenCalled();
  postAutomatically.mockRejectedValueOnce(new Error('private response'));
  await expect(worker.process(post)).rejects.toThrow(
    /^WooCommerce automatic posting failed\.$/,
  );
  expect(postAutomatically).toHaveBeenCalledWith(1, connector, 4, 'abc');
  expect(db.destroy).toHaveBeenCalledTimes(4);
});
