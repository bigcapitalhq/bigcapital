import { Ability } from '@casl/ability';
import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import knex, { type Knex } from 'knex';
import { knexSnakeCaseMappers } from 'objection';
import { ValidationPipe } from '@/common/pipes/ClassValidation.pipe';
import { ItemAction } from '@/interfaces/Item';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { AddItemImagesService } from './AddItemImages.service';
import { CreateItemDto, EditItemDto } from './dtos/Item.dto';
import { ItemImageLibraryGuard } from './ItemImageLibrary.guard';
import { ERRORS, MAX_ITEM_IMAGES } from './Items.constants';
import { LinkItemImagesService } from './LinkItemImages.service';
import type { Item } from './models/Item';
import { ItemImage } from './models/ItemImage';

/** Build tenant-scoped model doubles shared by the upload and item command tests. */
function imageLibrary() {
  const trx = {} as Knex.Transaction;
  const item = { id: 42, $set: jest.fn() } as unknown as Item;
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
    forUpdate: jest.fn().mockResolvedValue([]),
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
  const links = new LinkItemImagesService(itemModel, imageModel);
  const storage = { uploadObject: jest.fn(), deleteObjects: jest.fn() };
  const processor = {
    process: jest.fn().mockResolvedValue({
      mimeType: 'image/png',
      extension: 'png',
      thumbnail: Buffer.from('thumb'),
    }),
  };
  const transactions = {
    /** Run a batch against the same transaction passed to the item commands. */
    withTransaction(work: (transaction: Knex.Transaction) => Promise<unknown>) {
      return work(trx);
    },
  };
  const uploads = new AddItemImagesService(
    transactions as never,
    { get: jest.fn().mockReturnValue('tenant') } as never,
    storage as never,
    processor as never,
    links,
    itemModel,
    imageModel,
  );
  return { item, items, images, trx, links, uploads, storage };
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
  const { uploads, images, storage, items } = imageLibrary();
  const files = [
    { originalname: 'z.png' },
    { originalname: 'a.png' },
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
  await uploads.getUnlinkedItemImages();
  expect(images.whereNull).toHaveBeenCalledWith('itemId');
  expect(images.orderBy).toHaveBeenCalledWith('id', 'desc');
});

/** Failed batches must not leave an original behind if its thumbnail upload fails. */
it('cleans up storage after a partial upload failure', async () => {
  const { uploads, storage, images } = imageLibrary();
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
});

/** The old cover and explicitly removed image both return to the library. */
it('replaces the front, releases removed pictures and sets the primary thumbnail', async () => {
  const { item, items, images, links, trx } = imageLibrary();
  images.forUpdate.mockResolvedValue([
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
});

/** Verify actual MariaDB bindings and the cover for an edit containing only a reorder. */
it('reorders saved thumbnails without changing roles or uploading files', async () => {
  const { item, items, images, links, trx } = imageLibrary();
  const front = { id: 5, type: 'front', thumbnailKey: 'front' };
  const other = { id: 8, type: 'other', thumbnailKey: 'other' };
  images.forUpdate.mockResolvedValue([front, other]);
  images.modify.mockResolvedValue([other, front]);
  await links.apply(item, [], [], trx, [8, 5]);

  expect(images.patch).toHaveBeenCalledTimes(1);
  expect(images.modify).toHaveBeenCalledWith('inDisplayOrder');
  expect(items.patch).toHaveBeenCalledWith({ pictureUri: 'other' });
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
  const { item, items, images, links, trx } = imageLibrary();
  const rear = { id: 2, type: 'rear', thumbnailKey: 'rear' };
  const front = { id: 4, type: 'front', thumbnailKey: 'new' };
  images.forUpdate.mockResolvedValue([
    { id: 1, type: 'front' },
    rear,
    { id: 3, type: 'other' },
  ]);
  images.modify.mockResolvedValue([rear, front]);
  await links.apply(item, [{ id: 4, type: 'front' }], [3], trx, [2, 4]);
  expect(items.patch).toHaveBeenCalledWith({ pictureUri: 'rear' });
  images.forUpdate.mockResolvedValue([rear, front]);
  images.modify.mockResolvedValue([]);
  await links.apply(item, [], [2, 4], trx, []);
  expect(items.patch).toHaveBeenLastCalledWith({ pictureUri: null });
});

/** Never reorder a partial, stale or duplicate list, including IDs being released. */
it('rejects invalid orders before making image changes', async () => {
  const { item, items, images, links, trx } = imageLibrary();
  images.forUpdate.mockResolvedValue([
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
});

/** A competing save can take a selected picture while the dialog is open. */
it('fails the save when another item has already claimed a selection', async () => {
  const { item, items, images, links, trx } = imageLibrary();
  images.patch.mockResolvedValue(0);
  await expect(
    links.apply(item, [{ id: 3, type: 'rear' }], [], trx),
  ).rejects.toMatchObject({ errorType: ERRORS.ITEM_IMAGE_NOT_FOUND });
  expect(items.patch).not.toHaveBeenCalled();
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
  images.forUpdate.mockResolvedValue(
    Array(MAX_ITEM_IMAGES).fill({ type: 'other' }),
  );
  await expect(links.apply(item, [front], [], trx)).rejects.toMatchObject({
    errorType: ERRORS.ITEM_IMAGES_LIMIT_EXCEEDED,
  });
  expect(images.patch).not.toHaveBeenCalled();
});
