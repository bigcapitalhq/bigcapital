import { Model, type QueryBuilder } from 'objection';
import { ITEM_IMAGE_TYPES } from '../Items.constants';
import { TenantBaseModel } from '@/modules/System/models/TenantBaseModel';

export type ItemImageType = 'front' | 'rear' | 'other';

export class ItemImage extends TenantBaseModel {
  public readonly id: number;
  public readonly itemId: number | null;
  public readonly key: string;
  public readonly thumbnailKey: string;
  public readonly type: ItemImageType;
  public readonly sortOrder: number | null;
  public readonly originName: string | null;
  public readonly mimeType: string | null;
  public readonly size: number | null;

  static get tableName() {
    return 'items_images';
  }

  /**
   * Timestamps columns.
   */
  get timestamps() {
    return ['createdAt', 'updatedAt'];
  }

  /**
   * Share the same order between the gallery, direct uploads and cover updates.
   */
  static get modifiers() {
    return {
      /**
       * Prefer explicit positions, then front, rear and other pictures by ID.
       */
      inDisplayOrder(query: QueryBuilder<ItemImage>) {
        query
          .orderByRaw('?? IS NULL', ['sortOrder'])
          .orderBy('sortOrder')
          .orderByRaw('FIELD(??, ?, ?, ?)', ['type', ...ITEM_IMAGE_TYPES])
          .orderBy('id');
      },
    };
  }

  /**
   * Relationship mapping.
   */
  static get relationMappings() {
    const { Item } = require('./Item');

    return {
      item: {
        relation: Model.BelongsToOneRelation,
        modelClass: Item,
        join: {
          from: 'items_images.itemId',
          to: 'items.id',
        },
      },
    };
  }
}
