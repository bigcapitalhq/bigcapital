import { Inject, Injectable } from '@nestjs/common';
import { Knex } from 'knex';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { S3StorageService } from '../S3/S3Storage.service';
import { Item } from './models/Item';
import { ItemImage } from './models/ItemImage';
import { LinkItemImagesService } from './LinkItemImages.service';
import { ServiceError } from './ServiceError';
import { ERRORS } from './Items.constants';

@Injectable()
export class DeleteItemImageService {
  constructor(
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
    let deletedKeys: string[] = [];

    await this.uow.withTransaction(async (trx: Knex.Transaction) => {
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

      deletedKeys = [foundImage.key, foundImage.thumbnailKey];

      await this.itemImageModel().query(trx).findById(imageId).delete();
      // Resolve and update the primary thumbnail from the remaining pictures in display order.
      await this.imageLinks.syncItemPictureUri(item, trx);
    }, trx);

    await this.uploader.deleteObjects(deletedKeys);
  }
}
