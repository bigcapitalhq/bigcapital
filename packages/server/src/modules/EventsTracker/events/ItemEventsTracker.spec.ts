import { Logger } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { ClsModule, ClsService } from 'nestjs-cls';
import { setImmediate } from 'node:timers/promises';
import { events } from '@/common/events/events';
import { ImportContextModule } from '@/modules/Import/ImportContext.module';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { EventTrackerService } from '../EventTracker.service';
import { POSTHOG_PROVIDER } from '../PostHog.constants';
import { ItemEventsTracker } from './ItemEventsTracker';

/** Exercise the registered image listeners and identity lookup without sending analytics. */
describe('Item image tracking', () => {
  let moduleRef: TestingModule;
  const capture = jest.fn();
  const tenancy = {
    getTenant: jest.fn().mockResolvedValue({ id: 22 }),
    getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
  };
  const photo = { id: 1, originName: 'private.png', key: 'private/key' };
  const second = { id: 2 };
  const third = { id: 3 };

  /** Subscribe the real tracker to Nest events with a local PostHog capture spy. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot(),
        ImportContextModule,
        ClsModule.forRoot({ global: true }),
      ],
      providers: [
        ItemEventsTracker,
        EventTrackerService,
        { provide: TenancyContext, useValue: tenancy },
        { provide: POSTHOG_PROVIDER, useValue: { capture } },
      ],
    }).compile();
    await moduleRef.init();
  });

  /** Keep each assertion independent of prior captures and warnings. */
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  /** Release the application event listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  /**
   * Emit from an authenticated request and flush any completed transaction callbacks.
   */
  async function emit(
    event: string,
    payload: object,
    executionPromise = Promise.resolve(),
  ) {
    const cls = moduleRef.get(ClsService);
    await cls.run(
      /**
       * Keep the user's identity available to deferred captures.
       */
      async () => {
        cls.set('userId', 11);
        await moduleRef.get(EventEmitter2).emitAsync(event, {
          ...payload,
          trx: { executionPromise },
        });
      },
    );
    await setImmediate();
  }

  /**
   * Assert the complete allowlist of properties forwarded to PostHog.
   */
  function expectCapture(
    event: string,
    properties: Record<string, number | boolean>,
  ) {
    expect(capture).toHaveBeenCalledWith({
      event,
      distinctId: 'tenant-22-user-11',
      groups: { organization: '22' },
      properties: { ...properties, userId: 11, tenantId: 22 },
    });
  }

  /** Only a committed upload should count, even when the request context has returned. */
  it('captures one library upload after commit without file metadata', async () => {
    let commit: () => void;
    const pending = new Promise<void>(
      /**
       * Control when the transaction completes.
       */
      (resolve) => {
        commit = resolve;
      },
    );
    const batch = { itemId: null, images: [photo, second], files: [photo] };
    await emit(events.itemImage.onAdding, batch);
    await emit(events.itemImage.onAdded, batch, pending);
    expect(capture).not.toHaveBeenCalled();
    commit();
    await setImmediate();
    expect(capture).toHaveBeenCalledTimes(1);
    expectCapture('Item images added', { imageCount: 2, directUpload: false });
  });

  /** A direct upload links the new picture to an existing gallery in the same operation. */
  it('counts the direct upload and its link once each', async () => {
    await emit(events.itemImage.onLinked, {
      oldImages: [photo],
      images: [photo, second],
      links: [second],
      removedImageIds: [],
    });
    await emit(events.itemImage.onAdded, { itemId: 42, images: [second] });
    expect(capture).toHaveBeenCalledTimes(2);
    expectCapture('Item images added', { imageCount: 1, directUpload: true });
    expectCapture('Item images linked', {
      imageCount: 2,
      linkedCount: 1,
      coverChanged: false,
    });
  });

  /** A replacement moves positions without changing the order of the remaining pictures. */
  it('distinguishes replacement from reordering and permanent deletion', async () => {
    await emit(events.itemImage.onLinked, {
      oldImages: [photo, second],
      images: [second, third],
      links: [third],
      removedImageIds: [1],
      imageOrder: [2, 3],
    });
    expect(capture).toHaveBeenCalledTimes(2);
    expectCapture('Item images linked', {
      imageCount: 2,
      linkedCount: 1,
      coverChanged: true,
    });
    expectCapture('Item images unlinked', {
      imageCount: 2,
      unlinkedCount: 1,
      coverChanged: true,
    });
  });

  /** Ignore unmodified galleries and count a change to the first thumbnail. */
  it('captures a reorder only when retained photos change relative order', async () => {
    const gallery = {
      oldImages: [photo, second],
      links: [],
      removedImageIds: [],
    };
    await emit(events.itemImage.onLinked, {
      ...gallery,
      images: [photo, second],
      imageOrder: [1, 2],
    });
    await emit(events.itemImage.onLinked, {
      ...gallery,
      images: [second, photo],
      imageOrder: [2, 1],
    });
    expect(capture).toHaveBeenCalledTimes(1);
    expectCapture('Item images reordered', {
      imageCount: 2,
      coverChanged: true,
    });
  });

  /** Rollbacks and pre-delete events should never reach the analytics provider. */
  it('counts only committed permanent deletions', async () => {
    const deletion = { oldImage: photo, images: [] };
    await emit(events.itemImage.onDeleting, deletion);
    await emit(
      events.itemImage.onDeleted,
      deletion,
      Promise.reject(new Error('rollback')),
    );
    expect(tenancy.getTenant).not.toHaveBeenCalled();
    await emit(events.itemImage.onDeleted, deletion);
    expect(capture).toHaveBeenCalledTimes(1);
    expectCapture('Item image deleted', { remainingImageCount: 0 });
  });

  /** A failed identity lookup must stay isolated from the transaction callback. */
  it('handles tracking failures without logging item or file information', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    tenancy.getTenant.mockRejectedValueOnce(
      new Error('private lookup failure'),
    );
    await emit(events.itemImage.onDeleted, { oldImage: photo, images: [] });
    expect(capture).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'Could not track PostHog event "Item image deleted".',
    );
  });
});
