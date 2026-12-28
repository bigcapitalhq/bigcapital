import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { events } from '@/common/events/events';
import type {
  IItemImageDeletingPayload,
  IItemImageDeletedPayload,
} from '@/interfaces/Item';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { runAfterTransaction } from '../Tenancy/TenancyDB/TransactionsHooks';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { S3StorageService } from '../S3/S3Storage.service';
import { Item } from './models/Item';
import { ItemImage } from './models/ItemImage';
import { LinkItemImagesService } from './LinkItemImages.service';
import { ServiceError } from './ServiceError';
import { ERRORS } from './Items.constants';

@Injectable()
export class DeleteItemImageService {
  /**
   * Set up tenant image deletion, storage cleanup and transactional events.
   */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly uploader: S3StorageService,
    private readonly imageLinks: LinkItemImagesService,

    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,

    @Inject(ItemImage.name)
    private readonly itemImageModel: TenantModelProxy<typeof ItemImage>,
  ) {}

  /**
   * Deletes the given item image.
   * @param {number} itemId - The item id.
   * @param {number} imageId - The item image id.
   */
  public async deleteItemImage(
    itemId: number,
    imageId: number,
    trx?: Knex.Transaction,
  ): Promise<void> {
    const deletedKeys = await this.uow.withTransaction(
      /**
       * Delete the picture and refresh the cover in the same transaction as both events.
       */
      async (trx: Knex.Transaction) => {
        // Serializes image mutations for the same item.
        const item = await this.itemModel()
          .query(trx)
          .findById(itemId)
          .forUpdate()
          .throwIfNotFound();

        const foundImage = await this.itemImageModel()
          .query(trx)
          .findOne({ id: imageId, itemId });

        if (!foundImage) {
          throw new ServiceError(
            ERRORS.ITEM_IMAGE_NOT_FOUND,
            'The item image was not found.',
          );
        }

        const keys = [foundImage.key, foundImage.thumbnailKey];
        const payload: IItemImageDeletingPayload = {
          itemId,
          item,
          imageId,
          oldImage: foundImage,
          trx,
        };
        await this.eventEmitter.emitAsync(events.itemImage.onDeleting, payload);

        await this.itemImageModel().query(trx).findById(imageId).delete();
        // Resolve and update the primary thumbnail from the remaining pictures in display order.
        const images = await this.imageLinks.syncItemPictureUri(item, trx);
        await this.eventEmitter.emitAsync(events.itemImage.onDeleted, {
          ...payload,
          images,
        } satisfies IItemImageDeletedPayload);
        return keys;
      },
      trx,
    );

    if (trx) {
      runAfterTransaction(
        trx,
        /**
         * Keep the objects if another subscriber rolls back the enclosing transaction.
         */
        () => this.uploader.deleteObjects(deletedKeys),
      );
      return;
    }
    await this.uploader.deleteObjects(deletedKeys);
  }
}
