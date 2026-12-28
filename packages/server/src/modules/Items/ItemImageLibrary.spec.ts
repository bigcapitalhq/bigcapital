import { Ability } from '@casl/ability';
import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { setImmediate } from 'node:timers/promises';
import knex, { type Knex } from 'knex';
import { knexSnakeCaseMappers } from 'objection';
import { events } from '@/common/events/events';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { ItemAction } from '@/interfaces/Item';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { AddItemImagesService } from './AddItemImages.service';
import { DeleteItemImageService } from './DeleteItemImage.service';
import { CreateItemDto, EditItemDto } from './dtos/Item.dto';
import { ItemImageLibraryGuard } from './ItemImageLibrary.guard';
import { ERRORS, MAX_ITEM_IMAGES } from './Items.constants';
import { LinkItemImagesService } from './LinkItemImages.service';
import { Item } from './models/Item';
import { ItemImage } from './models/ItemImage';

/**
 * Build tenant-scoped model doubles shared by the upload and item command tests.
 */
function imageLibrary() {
  const emitter = new EventEmitter2();
  const emit = jest.spyOn(emitter, 'emitAsync');
  const trx = {} as Knex.Transaction;
  const item = Item.fromJson({ id: 42 });
  const items = {
    findById: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockReturnThis(),
    throwIfNotFound: jest.fn().mockResolvedValue(item),
    patch: jest.fn(),
  };
  const images = {
    where: jest.fn().mockReturnThis(),
    whereIn: jest.fn().mockReturnThis(),
    whereNull: jest.fn().mockReturnThis(),
    forUpdate: jest.fn().mockReturnThis(),
    findOne: jest.fn(),
    findById: jest.fn().mockReturnThis(),
    delete: jest.fn(),
    orderBy: jest.fn().mockResolvedValue([]),
    modify: jest.fn().mockResolvedValue([]),
    patch: jest.fn().mockResolvedValue(1),
    insert: jest.fn().mockReturnThis(),
  };
  const itemModel = jest
    .fn()
    .mockReturnValue({ query: jest.fn().mockReturnValue(items) });
  const imageModel = jest
    .fn()
    .mockReturnValue({ query: jest.fn().mockReturnValue(images) });
  const links = new LinkItemImagesService(emitter, itemModel, imageModel);
  const storage = { uploadObject: jest.fn(), deleteObjects: jest.fn() };
  const processor = {
    process: jest.fn().mockResolvedValue({
      mimeType: 'image/png',
      extension: 'png',
      thumbnail: Buffer.from('thumb'),
    }),
  };
  const transactions = {
    /**
     * Run a batch against the same transaction passed to the item commands.
     */
    withTransaction(
      work: (transaction: Knex.Transaction) => Promise<unknown>,
      transaction = trx,
    ) {
      return work(transaction);
    },
  };
  const uploads = new AddItemImagesService(
    emitter,
    transactions as never,
    { get: jest.fn().mockReturnValue('tenant') } as never,
    storage as never,
    processor as never,
    links,
    itemModel,
    imageModel,
  );
  const deletions = new DeleteItemImageService(
    emitter,
    transactions as never,
    storage as never,
    links,
    itemModel,
    imageModel,
  );
  return {
    item,
    items,
    images,
    trx,
    links,
    uploads,
    deletions,
    storage,
    emit,
    emitter,
  };
}

/** Check that the picker respects the current tenant's create and edit permissions. */
it.each([
  [ItemAction.CREATE, true],
  [ItemAction.EDIT, true],
  [ItemAction.VIEW, false],
] as const)('checks library access for item %s', (action, allowed) => {
  const ability = new Ability([{ action, subject: AbilitySubject.Item }]);
  const context = {
    switchToHttp: jest.fn().mockReturnValue({
      getRequest: jest.fn().mockReturnValue({ ability }),
    }),
  } as unknown as ExecutionContext;
  expect(new ItemImageLibraryGuard().canActivate(context)).toBe(allowed);
});

/** Exercise the application's nested request validation for both save endpoints. */
it.each([CreateItemDto, EditItemDto])(
  'validates image links on %p',
  async (metatype) => {
    const pipe = new ValidationPipe();
    const metadata = { type: 'body', metatype } as const;
    const body = {
      name: 'Desk',
      type: 'inventory',
      imageLinks: [{ id: 8, type: 'front' }],
      imageOrder: [8],
    };
    await expect(pipe.transform(body, metadata)).resolves.toMatchObject(body);
    await expect(
      pipe.transform(
        { ...body, imageLinks: [{ id: 8, type: 'sideways' }] },
        metadata,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    for (const imageOrder of [[8, 8], [0], ['8'], [1.5], null, '8']) {
      await expect(
        pipe.transform({ ...body, imageOrder }, metadata),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  },
);

/** A fresh batch stays available in the library without changing any item. */
it('stages files in selection order and reads unlinked pictures newest first', async () => {
  const { uploads, images, storage, items, trx, emit } = imageLibrary();
  const files = [
    { originalname: 'z.png', size: 10, buffer: Buffer.alloc(10) },
    { originalname: 'a.png', size: 12, buffer: Buffer.alloc(12) },
  ] as Express.Multer.File[];
  images.insert
    .mockResolvedValueOnce({ id: 1 })
    .mockResolvedValueOnce({ id: 2 });
  await expect(uploads.addItemImages(null, files, 'other')).resolves.toEqual([
    { id: 1 },
    { id: 2 },
  ]);
  expect(storage.uploadObject).toHaveBeenCalledTimes(4);
  expect(images.insert).toHaveBeenNthCalledWith(
    1,
    expect.objectContaining({
      itemId: null,
      originName: 'z.png',
      key: expect.stringMatching(/^tenant\/items\/library\//),
    }),
  );
  expect(items.findById).not.toHaveBeenCalled();
  const payload = {
    item: null,
    itemId: null,
    type: 'other',
    files: [
      { originName: 'z.png', mimeType: 'image/png', size: 10 },
      { originName: 'a.png', mimeType: 'image/png', size: 12 },
    ],
    trx,
  };
  expect(emit.mock.calls).toEqual([
    [events.itemImage.onAdding, payload],
    [events.itemImage.onAdded, { ...payload, images: [{ id: 1 }, { id: 2 }] }],
  ]);
  await uploads.getUnlinkedItemImages();
  expect(images.whereNull).toHaveBeenCalledWith('itemId');
  expect(images.orderBy).toHaveBeenCalledWith('id', 'desc');
});

/** Direct uploads link in the same transaction and only report new rows as added. */
it('distinguishes the uploaded batch from the resulting gallery', async () => {
  const { uploads, images, item, trx, emit } = imageLibrary();
  const existing = { id: 7, type: 'other', thumbnailKey: 'existing' };
  const added = { id: 8, itemId: item.id, type: 'front', thumbnailKey: 'new' };
  images.insert.mockResolvedValue({ id: 8, itemId: null, type: 'other' });
  images.modify
    .mockResolvedValueOnce([existing])
    .mockResolvedValueOnce([added, existing]);

  const file = { originalname: 'photo.png', size: 20 } as Express.Multer.File;
  await expect(
    uploads.addItemImages(item.id, [file], 'front'),
  ).resolves.toEqual([added, existing]);
  const context = { itemId: item.id, item, trx };
  expect(emit.mock.calls).toEqual([
    [events.itemImage.onAdding, expect.objectContaining(context)],
    [events.itemImage.onLinking, expect.objectContaining(context)],
    [
      events.itemImage.onLinked,
      expect.objectContaining({ ...context, images: [added, existing] }),
    ],
    [
      events.itemImage.onAdded,
      expect.objectContaining({ ...context, images: [added], type: 'front' }),
    ],
  ]);
  expect(item.pictureUri).toBe('new');
});

it.each([events.itemImage.onAdding, events.itemImage.onAdded])(
  'cleans up both uploaded objects if a subscriber rejects %s',
  /**
   * Propagate listener errors through the unit of work and the storage cleanup path.
   */
  async (event) => {
    const { uploads, images, storage, emitter } = imageLibrary();
    emitter.on(
      event,
      jest.fn().mockRejectedValue(new Error('upload rejected')),
    );
    images.insert.mockResolvedValue({ id: 1 });
    await expect(
      uploads.addItemImages(null, [{} as Express.Multer.File], 'other'),
    ).rejects.toThrow('upload rejected');
    expect(images.insert).toHaveBeenCalledTimes(
      event === events.itemImage.onAdding ? 0 : 1,
    );
    expect(storage.deleteObjects).toHaveBeenCalledWith([
      storage.uploadObject.mock.calls[0][0].key,
      storage.uploadObject.mock.calls[1][0].key,
    ]);
  },
);

/** Failed batches must not leave an original behind if its thumbnail upload fails. */
it('cleans up storage after a partial upload failure', async () => {
  const { uploads, storage, images, emit } = imageLibrary();
  storage.uploadObject
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('failed'));
  await expect(
    uploads.addItemImages(null, [{} as Express.Multer.File], 'other'),
  ).rejects.toMatchObject({
    errorType: ERRORS.ITEM_IMAGE_UPLOAD_FAILED,
  });
  expect(storage.deleteObjects).toHaveBeenCalledWith([
    storage.uploadObject.mock.calls[0][0].key,
    storage.uploadObject.mock.calls[1][0].key,
  ]);
  expect(images.insert).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
});

/** The old cover and explicitly removed image both return to the library. */
it('replaces the front, releases removed pictures and sets the primary thumbnail', async () => {
  const { item, items, images, links, trx, emit } = imageLibrary();
  images.modify.mockResolvedValueOnce([
    { id: 1, type: 'front', sortOrder: 2 },
    { id: 2, type: 'other' },
  ]);
  images.modify.mockResolvedValue([
    { id: 3, type: 'front', thumbnailKey: 'cover' },
  ]);
  await links.apply(item, [{ id: 3, type: 'front' }], [2], trx);
  expect(items.forUpdate).toHaveBeenCalled();
  expect(images.whereNull).toHaveBeenCalledWith('itemId');
  expect(images.whereIn).toHaveBeenCalledWith('id', [3]);
  expect(images.patch).toHaveBeenCalledWith({
    itemId: item.id,
    type: 'front',
    sortOrder: 2,
  });
  expect(images.whereIn).toHaveBeenCalledWith(
    'id',
    expect.arrayContaining([1, 2]),
  );
  expect(images.patch).toHaveBeenCalledWith({
    itemId: null,
    type: 'other',
    sortOrder: null,
  });
  expect(items.patch).toHaveBeenCalledWith({ pictureUri: 'cover' });
  expect(emit).toHaveBeenCalledWith(
    events.itemImage.onLinked,
    expect.objectContaining({
      removedImageIds: expect.arrayContaining([1, 2]),
      links: [{ id: 3, type: 'front' }],
    }),
  );
});

/** Verify actual MariaDB bindings and the cover for an edit containing only a reorder. */
it('reorders saved thumbnails without changing roles or uploading files', async () => {
  const { item, items, images, links, trx, emit } = imageLibrary();
  const front = { id: 5, type: 'front', thumbnailKey: 'front' };
  const other = { id: 8, type: 'other', thumbnailKey: 'other' };
  images.modify.mockResolvedValueOnce([front, other]);
  images.modify.mockResolvedValue([other, front]);
  await links.apply(item, [], [], trx, [8, 5]);

  expect(images.patch).toHaveBeenCalledTimes(1);
  expect(images.modify).toHaveBeenCalledWith('inDisplayOrder');
  expect(items.patch).toHaveBeenCalledWith({ pictureUri: 'other' });
  const payload = {
    itemId: item.id,
    item,
    oldImages: [front, other],
    links: [],
    removedImageIds: [],
    imageOrder: [8, 5],
    trx,
  };
  expect(emit.mock.calls).toEqual([
    [events.itemImage.onLinking, payload],
    [events.itemImage.onLinked, { ...payload, images: [other, front] }],
  ]);
  const db = knex({
    client: 'mysql',
    ...knexSnakeCaseMappers({ upperCase: true }),
  });
  try {
    const update = ItemImage.query(db)
      .patch(images.patch.mock.calls[0][0])
      .toKnexQuery()
      .toSQL();
    expect(update.sql).toContain('`SORT_ORDER` = FIELD(`ID`, ?, ?)');
    expect(update.bindings).toEqual([8, 5]);
    const read = ItemImage.query(db)
      .modify('inDisplayOrder')
      .toKnexQuery()
      .toSQL();
    expect(read.sql).toContain(
      '`SORT_ORDER` IS NULL, `SORT_ORDER` asc, FIELD(`TYPE`, ?, ?, ?), `ID` asc',
    );
    expect(read.bindings).toEqual(['front', 'rear', 'other']);
  } finally {
    await db.destroy();
  }
});

/** Check the final membership when adding, removing and replacing pictures in one save. */
it('orders new and retained pictures together and clears the last cover', async () => {
  const { item, items, images, links, trx, emit } = imageLibrary();
  const rear = { id: 2, type: 'rear', thumbnailKey: 'rear' };
  const front = { id: 4, type: 'front', thumbnailKey: 'new' };
  images.modify.mockResolvedValueOnce([
    { id: 1, type: 'front' },
    rear,
    { id: 3, type: 'other' },
  ]);
  images.modify.mockResolvedValue([rear, front]);
  await links.apply(item, [{ id: 4, type: 'front' }], [3], trx, [2, 4]);
  expect(items.patch).toHaveBeenCalledWith({ pictureUri: 'rear' });
  images.modify.mockResolvedValueOnce([rear, front]);
  images.modify.mockResolvedValue([]);
  await links.apply(item, [], [2, 4], trx, []);
  expect(items.patch).toHaveBeenLastCalledWith({ pictureUri: null });
  expect(emit).toHaveBeenLastCalledWith(
    events.itemImage.onLinked,
    expect.objectContaining({
      oldImages: [rear, front],
      removedImageIds: [2, 4],
      images: [],
    }),
  );
});

/** A link subscriber may veto a validated change before any picture is claimed. */
it('awaits the linking hook before writing the gallery', async () => {
  const { emitter, emit, item, images, items, links, trx } = imageLibrary();
  emitter.on(
    events.itemImage.onLinking,
    jest.fn().mockRejectedValue(new Error('link rejected')),
  );
  await expect(
    links.apply(item, [{ id: 5, type: 'other' }], [], trx, [5]),
  ).rejects.toThrow('link rejected');
  expect(images.patch).not.toHaveBeenCalled();
  expect(items.patch).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledTimes(1);
});

/** Deletion hooks see the removed row and the final gallery without generating link events. */
it('publishes deletion around the write and updated cover', async () => {
  const { item, items, images, deletions, storage, trx, emit } = imageLibrary();
  const oldImage = { id: 3, key: 'original', thumbnailKey: 'old' };
  const remaining = { id: 4, thumbnailKey: 'next' };
  images.findOne.mockResolvedValue(oldImage);
  images.modify.mockResolvedValue([remaining]);
  await deletions.deleteItemImage(item.id, oldImage.id);
  const payload = {
    itemId: item.id,
    item,
    imageId: oldImage.id,
    oldImage,
    trx,
  };
  expect(emit.mock.calls).toEqual([
    [events.itemImage.onDeleting, payload],
    [events.itemImage.onDeleted, { ...payload, images: [remaining] }],
  ]);
  expect(emit.mock.invocationCallOrder[0]).toBeLessThan(
    images.delete.mock.invocationCallOrder[0],
  );
  expect(items.patch.mock.invocationCallOrder[0]).toBeLessThan(
    emit.mock.invocationCallOrder[1],
  );
  expect(item.pictureUri).toBe('next');
  expect(storage.deleteObjects).toHaveBeenCalledWith(['original', 'old']);
});

/** No deletion should be advertised for an image outside the requested item. */
it('skips deletion events when the image is missing', async () => {
  const { item, deletions, storage, emit } = imageLibrary();
  await expect(deletions.deleteItemImage(item.id, 99)).rejects.toMatchObject({
    errorType: ERRORS.ITEM_IMAGE_NOT_FOUND,
  });
  expect(emit).not.toHaveBeenCalled();
  expect(storage.deleteObjects).not.toHaveBeenCalled();
});

/** A failed deletion transaction must leave the original and thumbnail intact. */
it('keeps stored files when a deletion subscriber rejects', async () => {
  const { item, images, deletions, storage, emitter } = imageLibrary();
  images.findOne.mockResolvedValue({
    id: 3,
    key: 'original',
    thumbnailKey: 'old',
  });
  emitter.on(
    events.itemImage.onDeleted,
    jest.fn().mockRejectedValue(new Error('delete rejected')),
  );
  await expect(deletions.deleteItemImage(item.id, 3)).rejects.toThrow(
    'delete rejected',
  );
  expect(storage.deleteObjects).not.toHaveBeenCalled();
});

/** A caller can roll back its own transaction after the deletion hooks complete. */
it('defers object cleanup until the enclosing transaction commits', async () => {
  const { item, images, deletions, storage, trx } = imageLibrary();
  images.findOne.mockResolvedValue({
    id: 3,
    key: 'original',
    thumbnailKey: 'old',
  });
  let commit: () => void;
  const executionPromise = new Promise<void>(
    /**
     * Let the test control when Knex signals a successful commit.
     */
    (resolve) => {
      commit = resolve;
    },
  );
  Object.assign(trx, { executionPromise });
  await deletions.deleteItemImage(item.id, 3, trx);
  expect(storage.deleteObjects).not.toHaveBeenCalled();
  commit();
  // Allow the post-commit callback to run after Knex resolves its transaction promise.
  await setImmediate();
  expect(storage.deleteObjects).toHaveBeenCalledWith(['original', 'old']);
});

/** Never reorder a partial, stale or duplicate list, including IDs being released. */
it('rejects invalid orders before making image changes', async () => {
  const { item, items, images, links, trx, emit } = imageLibrary();
  images.modify.mockResolvedValue([
    { id: 1, type: 'front' },
    { id: 2, type: 'rear' },
  ]);
  for (const order of [[1, 2], [3], [3, 3], [2, 99], []]) {
    await expect(
      links.apply(item, [{ id: 3, type: 'front' }], [], trx, order),
    ).rejects.toMatchObject({ errorType: ERRORS.ITEM_IMAGE_NOT_FOUND });
  }
  expect(images.patch).not.toHaveBeenCalled();
  expect(items.patch).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalled();
});

/** A competing save can take a selected picture while the dialog is open. */
it('fails the save when another item has already claimed a selection', async () => {
  const { item, items, images, links, trx, emit } = imageLibrary();
  images.patch.mockResolvedValue(0);
  await expect(
    links.apply(item, [{ id: 3, type: 'rear' }], [], trx),
  ).rejects.toMatchObject({ errorType: ERRORS.ITEM_IMAGE_NOT_FOUND });
  expect(items.patch).not.toHaveBeenCalled();
  expect(emit).not.toHaveBeenCalledWith(
    events.itemImage.onLinked,
    expect.anything(),
  );
});

/** The client cannot remove another item's picture or submit ambiguous links. */
it('rejects unrelated removals, duplicate roles, duplicate IDs and excess images', async () => {
  const { item, images, links, trx } = imageLibrary();
  const front = { id: 3, type: 'front' } as const;
  await expect(links.apply(item, [], [4], trx)).rejects.toMatchObject({
    errorType: ERRORS.ITEM_IMAGE_NOT_FOUND,
  });
  await expect(
    links.apply(item, [front, { id: 5, type: 'front' }], [], trx),
  ).rejects.toMatchObject({ errorType: ERRORS.ITEM_IMAGE_INVALID_TYPE });
  await expect(
    links.apply(item, [front, { id: 3, type: 'rear' }], [], trx),
  ).rejects.toMatchObject({ errorType: ERRORS.ITEM_IMAGE_INVALID_TYPE });
  images.modify.mockResolvedValue(
    Array(MAX_ITEM_IMAGES).fill({ type: 'other' }),
  );
  await expect(links.apply(item, [front], [], trx)).rejects.toMatchObject({
    errorType: ERRORS.ITEM_IMAGES_LIMIT_EXCEEDED,
  });
  expect(images.patch).not.toHaveBeenCalled();
});
