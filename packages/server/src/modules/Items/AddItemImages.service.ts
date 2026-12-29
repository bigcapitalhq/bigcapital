import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { ClsService } from 'nestjs-cls';
import { Knex } from 'knex';
import { events } from '@/common/events/events';
import type {
  IItemImagesAddingPayload,
  IItemImagesAddedPayload,
} from '@/interfaces/Item';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { S3StorageService } from '../S3/S3Storage.service';
import { Item } from './models/Item';
import { ItemImage, ItemImageType } from './models/ItemImage';
import { ItemImageProcessor } from './ItemImageProcessor';
import { LinkItemImagesService } from './LinkItemImages.service';
import { ServiceError } from './ServiceError';
import {
  ERRORS,
  ITEM_IMAGE_TYPES,
  MAX_ITEM_IMAGES,
  MAX_ITEM_IMAGE_SIZE,
} from './Items.constants';

interface UploadedImageObject {
  key: string;
  thumbnailKey: string;
  mimeType: string;
}

@Injectable()
export class AddItemImagesService {
  /**
   * Set up tenant storage, image processing and transactional upload events.
   */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly clsService: ClsService,
    private readonly uploader: S3StorageService,
    private readonly processor: ItemImageProcessor,
    private readonly imageLinks: LinkItemImagesService,

    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,

    @Inject(ItemImage.name)
    private readonly itemImageModel: TenantModelProxy<typeof ItemImage>,
  ) {}

  /**
   * Validates the requested image role.
   * @param {string} type - The image role.
   */
  private assertImageType(type: string): asserts type is ItemImageType {
    if (!ITEM_IMAGE_TYPES.includes(type as ItemImageType)) {
      throw new ServiceError(
        ERRORS.ITEM_IMAGE_INVALID_TYPE,
        'The item image type is invalid.',
      );
    }
  }

  /**
   * Validates the uploaded files before processing.
   * @param {Express.Multer.File[]} files - Uploaded files.
   * @param {ItemImageType} type - The image role.
   */
  private validateFiles(files: Express.Multer.File[], type: ItemImageType) {
    if (!files || files.length === 0) {
      throw new ServiceError(
        ERRORS.ITEM_IMAGE_UPLOAD_FAILED,
        'No item images were uploaded.',
      );
    }
    if ((type === 'front' || type === 'rear') && files.length > 1) {
      throw new ServiceError(
        ERRORS.ITEM_IMAGE_INVALID_TYPE,
        'Only one image can be uploaded for the front or rear role.',
      );
    }
    if (files.length > MAX_ITEM_IMAGES) {
      throw new ServiceError(
        ERRORS.ITEM_IMAGES_LIMIT_EXCEEDED,
        `A single upload can include up to ${MAX_ITEM_IMAGES} images.`,
      );
    }
    for (const file of files) {
      if (file.size > MAX_ITEM_IMAGE_SIZE) {
        throw new ServiceError(
          ERRORS.ITEM_IMAGE_UPLOAD_FAILED,
          'The uploaded image exceeds the maximum allowed size.',
        );
      }
    }
  }

  /**
   * Only list images that no item in this tenant owns.
   */
  public async getUnlinkedItemImages(): Promise<ItemImage[]> {
    return this.itemImageModel()
      .query()
      .whereNull('itemId')
      .orderBy('id', 'desc');
  }

  /**
   * Uploads the given file and its thumbnail to S3.
   * @param {number | null} itemId - The item id, or null for a library upload.
   * @param {Express.Multer.File} file - The uploaded file.
   * @returns {Promise<UploadedImageObject>}
   */
  private async uploadFile(
    itemId: number | null,
    file: Express.Multer.File,
  ): Promise<UploadedImageObject> {
    const organizationId = this.clsService.get<string>('organizationId');
    if (!organizationId) {
      throw new ServiceError(
        ERRORS.ITEM_IMAGE_UPLOAD_FAILED,
        'Tenant context is required for uploads.',
      );
    }
    const processed = await this.processor.process(file.buffer);
    const baseKey = `${organizationId}/items/${itemId ?? 'library'}/${randomUUID()}`;
    const key = `${baseKey}.${processed.extension}`;
    const thumbnailKey = `${baseKey}-thumb.jpg`;

    try {
      await this.uploader.uploadObject({
        key,
        body: file.buffer,
        contentType: processed.mimeType,
      });
      await this.uploader.uploadObject({
        key: thumbnailKey,
        body: processed.thumbnail,
        contentType: 'image/jpeg',
      });
    } catch {
      await this.uploader.deleteObjects([key, thumbnailKey]);
      throw new ServiceError(
        ERRORS.ITEM_IMAGE_UPLOAD_FAILED,
        'The item image could not be uploaded.',
      );
    }

    return { key, thumbnailKey, mimeType: processed.mimeType };
  }

  /**
   * Uploads pictures in selection order and optionally links them to an item.
   * @param {number | null} itemId - The item id, or null for a library upload.
   * @param {Express.Multer.File[]} files - The uploaded files.
   * @param {string} type - The image role.
   * @returns {Promise<ItemImage[]>}
   */
  public async addItemImages(
    itemId: number | null,
    files: Express.Multer.File[],
    type: string,
  ): Promise<ItemImage[]> {
    this.assertImageType(type);
    this.validateFiles(files, type);

    // Validate the item before uploading anything to S3.
    const item =
      itemId === null
        ? null
        : await this.itemModel().query().findById(itemId).throwIfNotFound();

    const uploadedObjects: UploadedImageObject[] = [];

    try {
      // Process sequentially to keep memory usage predictable for large images.
      for (const file of files) {
        const object = await this.uploadFile(itemId, file);
        uploadedObjects.push(object);
      }

      return await this.uow.withTransaction(
        /**
         * Insert the whole batch and any immediate item links atomically.
         */
        async (trx: Knex.Transaction) => {
          const payload: IItemImagesAddingPayload = {
            itemId,
            item,
            type,
            files: files.map(
              /**
               * Report detected file types without passing upload buffers to listeners.
               */
              (file, index) => ({
                originName: file.originalname,
                mimeType: uploadedObjects[index].mimeType,
                size: file.size,
              }),
            ),
            trx,
          };
          await this.eventEmitter.emitAsync(events.itemImage.onAdding, payload);

          const inserted: ItemImage[] = [];
          // Objection does not support batch inserts on MySQL/MariaDB.
          for (let index = 0; index < files.length; index++) {
            const file = files[index];
            const image = await this.itemImageModel()
              .query(trx)
              .insert({
                ...uploadedObjects[index],
                itemId: null,
                type: 'other',
                originName: file.originalname,
                size: file.size,
              });
            inserted.push(image);
          }
          let images = inserted;
          let addedImages = inserted;
          if (item) {
            const links = inserted.map(
              /**
               * Assign the direct upload's role to every picture in the batch.
               */
              ({ id }) => ({ id, type }),
            );
            images = await this.imageLinks.apply(item, links, [], trx);
            const addedIds = new Set(
              links.map(
                /**
                 * Identify the uploaded rows in the refreshed gallery.
                 */
                ({ id }) => id,
              ),
            );
            addedImages = images.filter(
              /**
               * Exclude pre-existing pictures from the upload notification.
               */
              (image) => addedIds.has(image.id),
            );
          }
          await this.eventEmitter.emitAsync(events.itemImage.onAdded, {
            ...payload,
            images: addedImages,
          } satisfies IItemImagesAddedPayload);
          return images;
        },
      );
    } catch (error) {
      await this.uploader.deleteObjects(
        uploadedObjects.flatMap(
          /**
           * Collect both keys for rollback cleanup.
           */
          (object) => [object.key, object.thumbnailKey],
        ),
      );
      throw error;
    }
  }

  /**
   * Retrieves the item images with presigned URLs.
   * @param {ItemImage[]} images - The item images.
   * @returns {Promise<Array<ItemImage & { imageUri: string | null; thumbnailUri: string | null }>>}
   */
  public async withPresignedUrls(images: ItemImage[]) {
    const urls = await this.uploader.getPresignedUrls(
      images.flatMap((image) => [image.key, image.thumbnailKey]),
    );
    return images.map((image) => ({
      ...image,
      imageUri: urls[image.key] ?? null,
      thumbnailUri: urls[image.thumbnailKey] ?? null,
    }));
  }
}
