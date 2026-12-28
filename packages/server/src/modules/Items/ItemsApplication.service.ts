import { Knex } from 'knex';
import { CreateItemService } from './CreateItem.service';
import { DeleteItemService } from './DeleteItem.service';
import { EditItemService } from './EditItem.service';
import { InactivateItem } from './InactivateItem.service';
import { ActivateItemService } from './ActivateItem.service';
import { GetItemService } from './GetItem.service';
import { ItemTransactionsService } from './ItemTransactions.service';
import { Injectable } from '@nestjs/common';
import { GetItemsService } from './GetItems.service';
import { EditItemDto, CreateItemDto } from './dtos/Item.dto';
import { GetItemsQueryDto } from './dtos/GetItemsQuery.dto';
import { BulkDeleteItemsService } from './BulkDeleteItems.service';
import { ValidateBulkDeleteItemsService } from './ValidateBulkDeleteItems.service';
import { AddItemImagesService } from './AddItemImages.service';
import { DeleteItemImageService } from './DeleteItemImage.service';
import { toItemImageResponse } from './ItemImages.utils';
import type { ItemImage } from './models/ItemImage';
import type { ItemImageResponseDto } from './dtos/ItemImage.dto';

@Injectable()
export class ItemsApplicationService {
  constructor(
    private readonly createItemService: CreateItemService,
    private readonly editItemService: EditItemService,
    private readonly deleteItemService: DeleteItemService,
    private readonly activateItemService: ActivateItemService,
    private readonly inactivateItemService: InactivateItem,
    private readonly getItemService: GetItemService,
    private readonly getItemsService: GetItemsService,
    private readonly itemTransactionsService: ItemTransactionsService,
    private readonly bulkDeleteItemsService: BulkDeleteItemsService,
    private readonly validateBulkDeleteItemsService: ValidateBulkDeleteItemsService,
    private readonly addItemImagesService: AddItemImagesService,
    private readonly deleteItemImageService: DeleteItemImageService,
  ) {}

  /**
   * Creates a new item.
   * @param {IItemDTO} createItemDto - The item DTO.
   * @param {Knex.Transaction} [trx] - The transaction.
   * @return {Promise<number>} - The created item id.
   */
  async createItem(
    createItemDto: CreateItemDto,
    _trx?: Knex.Transaction,
  ): Promise<number> {
    return this.createItemService.createItem(createItemDto);
  }

  /**
   * Edits an existing item.
   * @param {number} itemId - The item id.
   * @param {IItemDTO} editItemDto - The item DTO.
   * @param {Knex.Transaction} [trx] - The transaction.
   * @return {Promise<number>} - The updated item id.
   */
  async editItem(
    itemId: number,
    editItemDto: EditItemDto,
    trx?: Knex.Transaction,
  ): Promise<number> {
    return this.editItemService.editItem(itemId, editItemDto, trx);
  }

  /**
   * Deletes an existing item.
   * @param {number} itemId - The item id.
   * @return {Promise<void>}
   */
  async deleteItem(itemId: number): Promise<void> {
    return this.deleteItemService.deleteItem(itemId);
  }

  /**
   * Activates an item.
   * @param {number} itemId - The item id.
   * @returns {Promise<void>}
   */
  async activateItem(itemId: number): Promise<void> {
    return this.activateItemService.activateItem(itemId);
  }

  /**
   * Inactivates an item.
   * @param {number} itemId - The item id.
   * @returns {Promise<void>}
   */
  async inactivateItem(itemId: number): Promise<void> {
    return this.inactivateItemService.inactivateItem(itemId);
  }

  /**
   * Retrieves the item details of the given id with associated details.
   * @param {number} itemId - The item id.
   * @returns {Promise<IItem>} - The item details.
   */
  async getItem(itemId: number): Promise<any> {
    return this.getItemService.getItem(itemId);
  }

  /**
   * Retrieves the paginated filterable items list.
   * @param {Partial<IItemsFilter>} filterDTO
   */
  async getItems(filterDTO: Partial<GetItemsQueryDto>) {
    return this.getItemsService.getItems(filterDTO);
  }

  /**
   * Retrieves the item associated invoices transactions.
   * @param {number} itemId
   * @returns {Promise<any>}
   */
  async getItemInvoicesTransactions(itemId: number): Promise<any> {
    return this.itemTransactionsService.getItemInvoicesTransactions(itemId);
  }

  /**
   * Retrieves the item associated bills transactions.
   * @param {number} itemId
   * @returns {Promise<any>}
   */
  async getItemBillTransactions(itemId: number): Promise<any> {
    return this.itemTransactionsService.getItemBillTransactions(itemId);
  }

  /**
   * Retrieves the item associated estimates transactions.
   * @param {number} itemId
   * @returns {Promise<any>}
   */
  async getItemEstimatesTransactions(itemId: number): Promise<any> {
    return this.itemTransactionsService.getItemEstimateTransactions(itemId);
  }

  /**
   * Retrieves the item associated receipts transactions.
   * @param {number} itemId
   * @returns {Promise<any>}
   */
  async getItemReceiptsTransactions(itemId: number): Promise<any> {
    return this.itemTransactionsService.getItemReceiptTransactions(itemId);
  }

  /**
   * Validates which items can be deleted in bulk.
   * @param {number[]} itemIds - Array of item IDs to validate
   * @returns {Promise<{deletableCount: number, nonDeletableCount: number, deletableIds: number[], nonDeletableIds: number[]}>}
   */
  async validateBulkDeleteItems(itemIds: number[]): Promise<{
    deletableCount: number;
    nonDeletableCount: number;
    deletableIds: number[];
    nonDeletableIds: number[];
  }> {
    return this.validateBulkDeleteItemsService.validateBulkDeleteItems(itemIds);
  }

  /**
   * Deletes multiple items in bulk.
   * @param {number[]} itemIds - Array of item IDs to delete
   * @returns {Promise<void>}
   */
  async bulkDeleteItems(
    itemIds: number[],
    options?: { skipUndeletable?: boolean },
  ): Promise<void> {
    return this.bulkDeleteItemsService.bulkDeleteItems(itemIds, options);
  }

  /**
   * Return only public image metadata and tenant-authorized preview URLs.
   */
  private async imageResponse(images: ItemImage[]) {
    const imagesWithUrls =
      await this.addItemImagesService.withPresignedUrls(images);
    return { images: imagesWithUrls.map(toItemImageResponse) };
  }

  /**
   * Retrieve the unlinked pictures available for selection.
   */
  async getUnlinkedItemImages() {
    return this.imageResponse(
      await this.addItemImagesService.getUnlinkedItemImages(),
    );
  }

  /**
   * Upload pictures without linking them until the item is saved.
   */
  async uploadUnlinkedItemImages(files: Express.Multer.File[]) {
    const images = await this.addItemImagesService.addItemImages(
      null,
      files,
      'other',
    );
    return this.imageResponse(images);
  }

  /**
   * Uploads item images for the given item.
   * @param {number} itemId - The item id.
   * @param {Express.Multer.File[]} files - The uploaded files.
   * @param {string} type - The image role.
   * @returns {Promise<{ images: ItemImageResponseDto[] }>}
   */
  async addItemImages(
    itemId: number,
    files: Express.Multer.File[],
    type: string,
  ): Promise<{ images: ItemImageResponseDto[] }> {
    const images = await this.addItemImagesService.addItemImages(
      itemId,
      files,
      type,
    );
    return this.imageResponse(images);
  }

  /**
   * Deletes the given item image.
   * @param {number} itemId - The item id.
   * @param {number} imageId - The item image id.
   * @returns {Promise<void>}
   */
  async deleteItemImage(itemId: number, imageId: number): Promise<void> {
    return this.deleteItemImageService.deleteItemImage(itemId, imageId);
  }
}
