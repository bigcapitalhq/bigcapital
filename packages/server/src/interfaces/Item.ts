import { ApiProperty } from '@nestjs/swagger';
import { Knex } from 'knex';
import { Item } from '@/modules/Items/models/Item';
import type { ItemImageLinkDto } from '@/modules/Items/dtos/ItemImage.dto';
import type {
  ItemImage,
  ItemImageType,
} from '@/modules/Items/models/ItemImage';
// import { AbilitySubject } from '@/interfaces';
// import { IFilterRole } from '@/interfaces/DynamicFilter';

export interface IItem {
  id: number;
  name: string;
  type: string;
  code: string;

  sellable: boolean;
  purchasable: boolean;

  costPrice: number;
  sellPrice: number;
  currencyCode: string;

  costAccountId: number;
  sellAccountId: number;
  inventoryAccountId: number;

  sellDescription: string;
  purchaseDescription: string;

  sellTaxRateId: number;
  purchaseTaxRateId: number;

  quantityOnHand: number;
  reorderPoint: number;

  note: string;
  active: boolean;

  categoryId: number;
  userId: number;

  createdAt: Date;
  updatedAt: Date;
}

export class IItemDTO {
  @ApiProperty()
  name: string;

  @ApiProperty()
  type: string;

  @ApiProperty()
  code: string;

  @ApiProperty()
  sellable: boolean;

  @ApiProperty()
  purchasable: boolean;

  @ApiProperty()
  costPrice: number;

  @ApiProperty()
  sellPrice: number;

  @ApiProperty()
  currencyCode: string;

  @ApiProperty()
  costAccountId: number;

  @ApiProperty()
  sellAccountId: number;

  @ApiProperty()
  inventoryAccountId: number;

  @ApiProperty()
  sellDescription: string;

  @ApiProperty()
  purchaseDescription: string;

  @ApiProperty()
  sellTaxRateId: number;

  @ApiProperty()
  purchaseTaxRateId: number;

  @ApiProperty()
  quantityOnHand: number;

  @ApiProperty()
  reorderPoint: number;

  @ApiProperty()
  note: string;

  @ApiProperty()
  active: boolean;

  @ApiProperty()
  categoryId: number;
}

export type IItemCreateDTO = IItemDTO;
export type IItemEditDTO = IItemDTO;

// export interface IItemsService {
//   getItem(tenantId: number, itemId: number): Promise<IItem>;
//   deleteItem(tenantId: number, itemId: number): Promise<void>;
//   editItem(tenantId: number, itemId: number, itemDTO: IItemDTO): Promise<IItem>;
//   newItem(tenantId: number, itemDTO: IItemDTO): Promise<IItem>;
//   itemsList(
//     tenantId: number,
//     itemsFilter: IItemsFilter,
//   ): Promise<{ items: IItem[] }>;
// }

// export interface IItemsFilter extends IDynamicListFilterDTO {
//   stringifiedFilterRoles?: string;
//   page: number;
//   pageSize: number;
//   inactiveMode: boolean;
//   viewSlug?: string;
// }

// export interface IItemsAutoCompleteFilter {
//   limit: number;
//   keyword: string;
//   filterRoles?: IFilterRole[];
//   columnSortBy: string;
//   sortOrder: string;
// }

export interface IItemEventCreatedPayload {
  // tenantId: number;
  item: Item;
  itemId: number;
  trx: Knex.Transaction;
}

export interface IItemEventEditedPayload {
  item: Item;
  oldItem: Item;
  itemId: number;
  trx: Knex.Transaction;
}

export interface IItemEventDeletingPayload {
  // tenantId: number;
  trx: Knex.Transaction;
  oldItem: Item;
}

export interface IItemEventDeletedPayload {
  // tenantId: number;
  itemId: number;
  oldItem: Item;
  trx: Knex.Transaction;
}

export interface IItemEventActivatedPayload {
  item: Item;
  itemId: number;
  trx: Knex.Transaction;
}

export interface IItemEventInactivatedPayload {
  item: Item;
  itemId: number;
  trx: Knex.Transaction;
}

/** Validated upload metadata before insertion, with no item for library uploads. */
export interface IItemImagesAddingPayload {
  itemId: number | null;
  item: Item | null;
  type: ItemImageType;
  files: ReadonlyArray<Pick<ItemImage, 'originName' | 'mimeType' | 'size'>>;
  trx: Knex.Transaction;
}

/** Only the newly uploaded rows, including their final links for direct uploads. */
export interface IItemImagesAddedPayload extends IItemImagesAddingPayload {
  images: readonly ItemImage[];
}

/** A gallery edit, including reorder-only edits and implicit replacements. */
export interface IItemImagesLinkingPayload {
  itemId: number;
  item: Item;
  oldImages: readonly ItemImage[];
  links: ReadonlyArray<Readonly<ItemImageLinkDto>>;
  removedImageIds: readonly number[];
  imageOrder?: readonly number[];
  trx: Knex.Transaction;
}

/** The complete gallery in display order after the item's thumbnail is updated. */
export interface IItemImagesLinkedPayload extends IItemImagesLinkingPayload {
  images: readonly ItemImage[];
}

/** The image about to be permanently deleted from an item. */
export interface IItemImageDeletingPayload {
  itemId: number;
  item: Item;
  imageId: number;
  oldImage: ItemImage;
  trx: Knex.Transaction;
}

/** The deleted image and the remaining gallery after the thumbnail is updated. */
export interface IItemImageDeletedPayload extends IItemImageDeletingPayload {
  images: readonly ItemImage[];
}

export enum ItemAction {
  CREATE = 'Create',
  EDIT = 'Edit',
  DELETE = 'Delete',
  VIEW = 'View',
}

// export type ItemAbility = [ItemAction, AbilitySubject.Item];
