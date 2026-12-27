import { Knex } from 'knex';
import { defaultTo } from 'lodash';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Inject, Injectable, Scope } from '@nestjs/common';
import { IItemEventCreatedPayload } from '@/interfaces/Item';
import { events } from '@/common/events/events';
import { ItemsValidators } from './ItemValidator.service';
import { Item } from './models/Item';
import { UnitOfWork } from '../Tenancy/TenancyDB/UnitOfWork.service';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { CreateItemDto } from './dtos/Item.dto';
import { DEFAULT_ITEM_UNIT } from './Items.constants';
import { LinkItemImagesService } from './LinkItemImages.service';

@Injectable({ scope: Scope.REQUEST })
export class CreateItemService {
  /**
   * Constructor for the CreateItemService class.
   * @param {EventEmitter2} eventEmitter - Event emitter for publishing item creation events.
   * @param {UnitOfWork} uow - Unit of Work for tenant database transactions.
   * @param {ItemsValidators} validators - Service for validating item data.
   * @param {typeof Item} itemModel - The Item model class for database operations.
   */
  constructor(
    private readonly eventEmitter: EventEmitter2,
    private readonly uow: UnitOfWork,
    private readonly validators: ItemsValidators,
    private readonly imageLinksService: LinkItemImagesService,

    @Inject(Item.name)
    private readonly itemModel: TenantModelProxy<typeof Item>,
  ) {}

  /**
   * Validate the item, including names and item accounts visible in the caller's transaction.
   * @param itemDTO - Proposed item details.
   * @param trx - Active tenant transaction, when supplied.
   */
  async authorize(itemDTO: CreateItemDto, trx?: Knex.Transaction) {
    await this.validators.validateBatchTrackingEnabled(itemDTO);
    // Validate whether the given item name already exists on the storage.
    await this.validators.validateItemNameUniquiness(
      itemDTO.name,
      undefined,
      trx,
    );

    if (itemDTO.categoryId) {
      await this.validators.validateItemCategoryExistance(itemDTO.categoryId);
    }
    if (itemDTO.sellAccountId) {
      await this.validators.validateItemSellAccountExistance(
        itemDTO.sellAccountId,
        trx,
      );
    }
    // Validate the income account id existance if the item is sellable.
    this.validators.validateIncomeAccountExistance(
      itemDTO.sellable,
      itemDTO.sellAccountId,
    );
    if (itemDTO.costAccountId) {
      await this.validators.validateItemCostAccountExistance(
        itemDTO.costAccountId,
        trx,
      );
    }
    // Validate the cost account id existance if the item is purchasable.
    this.validators.validateCostAccountExistance(
      itemDTO.purchasable,
      itemDTO.costAccountId,
    );
    if (itemDTO.inventoryAccountId) {
      await this.validators.validateItemInventoryAccountExistance(
        itemDTO.inventoryAccountId,
        trx,
      );
    }
    if (itemDTO.purchaseTaxRateId) {
      await this.validators.validatePurchaseTaxRateExistance(
        itemDTO.purchaseTaxRateId,
      );
    }
    if (itemDTO.sellTaxRateId) {
      await this.validators.validateSellTaxRateExistance(itemDTO.sellTaxRateId);
    }
  }

  /**
   * Transforms the item DTO to model.
   * @param {CreateItemDto} itemDTO - Item DTO.
   * @return {IItem}
   */
  private transformNewItemDTOToModel(itemDTO: CreateItemDto) {
    return {
      ...itemDTO,
      inventoryTracking:
        itemDTO.type === 'inventory'
          ? (itemDTO.inventoryTracking ?? 'none')
          : 'none',
      unit: defaultTo(itemDTO.unit, DEFAULT_ITEM_UNIT),
      active: Boolean(defaultTo(itemDTO.active, true)),
      quantityOnHand: itemDTO.type === 'inventory' ? 0 : null,
      reorderPoint:
        itemDTO.type === 'inventory' ? (itemDTO.reorderPoint ?? null) : null,
      reorderPointNotified: false,
    };
  }

  /**
   * Creates a new item.
   * @param {IItemDTO} itemDTO
   * @return {Promise<number>} - The created item id.
   */
  public async createItem(
    itemDTO: CreateItemDto,
    trx?: Knex.Transaction,
  ): Promise<number> {
    // Authorize the item before creating.
    await this.authorize(itemDTO, trx);

    // Creates a new item with associated transactions under unit-of-work envirement.
    return this.uow.withTransaction<number>(async (trx: Knex.Transaction) => {
      const { imageLinks, removedImageIds, imageOrder, ...fields } = itemDTO;
      const itemInsert = this.transformNewItemDTOToModel(fields);

      // Inserts a new item and fetch the created item.
      const item = await this.itemModel()
        .query(trx)
        .insertAndFetch({
          ...itemInsert,
        });
      if (imageLinks?.length || removedImageIds?.length || imageOrder) {
        await this.imageLinksService.apply(
          item,
          imageLinks ?? [],
          removedImageIds ?? [],
          trx,
          imageOrder,
        );
      }
      // Triggers `onItemCreated` event.
      await this.eventEmitter.emitAsync(events.item.onCreated, {
        item,
        itemId: item.id,
        trx,
      } as IItemEventCreatedPayload);

      return item.id;
    }, trx);
  }
}
