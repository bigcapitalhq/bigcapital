import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { raw } from 'objection';
import { events } from '@/common/events/events';
import type {
  IItemImagesLinkingPayload,
  IItemImagesLinkedPayload,
} from '@/interfaces/Item';
import type { TenantModelProxy } from '../System/models/TenantBaseModel';
import type { ItemImageLinkDto } from './dtos/ItemImage.dto';
import { Item } from './models/Item';
import { ItemImage, type ItemImageType } from './models/ItemImage';
import { ERRORS, ITEM_IMAGE_TYPES, MAX_ITEM_IMAGES } from './Items.constants';
import { ServiceError } from './ServiceError';

@Injectable()
export class LinkItemImagesService {
  /**
   * Use the active tenant's tables and event emitter for gallery changes.
   */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,
    @Inject(ItemImage.name)
    private readonly itemImageModel: TenantModelProxy<typeof ItemImage>,
  ) {}

  /**
   * Reject ambiguous selections and group the uploads for one update per role.
   */
  private groupLinks(links: ItemImageLinkDto[]) {
    const roles = new Map<ItemImageType, number[]>();
    const seen = new Set<number>();
    for (const { id, type } of links) {
      if (
        !ITEM_IMAGE_TYPES.includes(type) ||
        (type !== 'other' && roles.has(type)) ||
        seen.has(id)
      ) {
        throw new ServiceError(
          ERRORS.ITEM_IMAGE_INVALID_TYPE,
          'Each image, front role and rear role can only be selected once.',
        );
      }
      seen.add(id);
      const ids = roles.get(type) ?? [];
      ids.push(id);
      roles.set(type, ids);
    }
    return roles;
  }

  /**
   * Resolves the thumbnail key of the primary item image.
   * @param {ItemImage[]} images - The item images in display order.
   * @returns {string | null}
   */
  private resolvePrimaryThumbnailKey(images: ItemImage[]): string | null {
    return images[0]?.thumbnailKey ?? null;
  }

  /**
   * Updates the item's primary thumbnail key and keeps the event payload in sync.
   * @param {Item} item - The saved item.
   * @param {Knex.Transaction} trx - The transaction.
   */
  public async syncItemPictureUri(item: Item, trx: Knex.Transaction) {
    const images = await this.itemImageModel()
      .query(trx)
      .where('itemId', item.id)
      .modify('inDisplayOrder');
    const pictureUri = this.resolvePrimaryThumbnailKey(images);
    await this.itemModel().query(trx).findById(item.id).patch({ pictureUri });
    item.$set({ pictureUri });
    return images;
  }

  /**
   * Apply the requested additions, removals and positions inside the item save transaction.
   */
  public async apply(
    item: Item,
    links: ItemImageLinkDto[],
    removedIds: number[],
    trx: Knex.Transaction,
    imageOrder?: number[],
  ): Promise<ItemImage[]> {
    const roles = this.groupLinks(links);

    // Serializes image mutations for the same item.
    await this.itemModel()
      .query(trx)
      .findById(item.id)
      .forUpdate()
      .throwIfNotFound();

    const current = await this.itemImageModel()
      .query(trx)
      .where('itemId', item.id)
      .forUpdate()
      .modify('inDisplayOrder');
    const release = new Set(removedIds);
    const ownedIds = new Set<number>();
    const replacedPositions = new Map<ItemImageType, number>();
    for (const image of current) {
      ownedIds.add(image.id);
      if (image.type !== 'other' && roles.has(image.type)) {
        release.add(image.id);
        // Direct replacements without a new order retain the previous thumbnail's position.
        if (image.sortOrder != null) {
          replacedPositions.set(image.type, image.sortOrder);
        }
      }
    }
    for (const id of removedIds) {
      if (!ownedIds.has(id)) {
        throw new ServiceError(
          ERRORS.ITEM_IMAGE_NOT_FOUND,
          'The picture is no longer linked to this item.',
        );
      }
    }
    if (current.length - release.size + links.length > MAX_ITEM_IMAGES) {
      throw new ServiceError(
        ERRORS.ITEM_IMAGES_LIMIT_EXCEEDED,
        `An item can have up to ${MAX_ITEM_IMAGES} images.`,
      );
    }

    if (imageOrder) {
      const finalIds = new Set(ownedIds);
      for (const id of release) finalIds.delete(id);
      for (const { id } of links) finalIds.add(id);
      if (
        imageOrder.length !== finalIds.size ||
        !imageOrder.every(
          /**
           * Consume each final ID once to reject stale, foreign or duplicate positions.
           */
          (id) => finalIds.delete(id),
        )
      ) {
        throw new ServiceError(
          ERRORS.ITEM_IMAGE_NOT_FOUND,
          'The image order must include every remaining item picture exactly once.',
        );
      }
    }

    const payload: IItemImagesLinkingPayload = {
      itemId: item.id,
      item,
      oldImages: current,
      links: links.map(
        /**
         * Keep the validated link commands independent of subscriber changes.
         */
        ({ id, type }) => ({ id, type }),
      ),
      removedImageIds: [...release],
      imageOrder: imageOrder?.slice(),
      trx,
    };
    await this.eventEmitter.emitAsync(events.itemImage.onLinking, payload);

    // The conditional UPDATE locks and claims only unlinked rows. A stale
    // selection aborts the entire save, including earlier changes to the item.
    for (const [type, ids] of roles) {
      const claimed = await this.itemImageModel()
        .query(trx)
        .whereNull('itemId')
        .whereIn('id', ids)
        .patch({
          itemId: item.id,
          type,
          sortOrder: replacedPositions.get(type) ?? null,
        });
      if (claimed !== ids.length) {
        throw new ServiceError(
          ERRORS.ITEM_IMAGE_NOT_FOUND,
          'One or more selected pictures are no longer available.',
        );
      }
    }

    // Replaced objects stay in storage and become available in the library.
    if (release.size) {
      await this.itemImageModel()
        .query(trx)
        .where('itemId', item.id)
        .whereIn('id', [...release])
        .patch({ itemId: null, type: 'other', sortOrder: null });
    }

    if (imageOrder?.length) {
      // MariaDB FIELD assigns all one-based positions in one item-scoped update.
      const placeholders = Array(imageOrder.length).fill('?').join(', ');
      await this.itemImageModel()
        .query(trx)
        .where('itemId', item.id)
        .patch({
          sortOrder: raw(`FIELD(??, ${placeholders})`, 'id', ...imageOrder),
        });
    }
    const images = await this.syncItemPictureUri(item, trx);
    await this.eventEmitter.emitAsync(events.itemImage.onLinked, {
      ...payload,
      images,
    } satisfies IItemImagesLinkedPayload);
    return images;
  }
}
