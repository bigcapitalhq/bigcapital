import type { Knex } from 'knex';
import { Injectable } from '@nestjs/common';
import { DeleteInventoryAdjustmentService } from './commands/DeleteInventoryAdjustment.service';
import { PublishInventoryAdjustmentService } from './commands/PublishInventoryAdjustment.service';
import { CreateQuickInventoryAdjustmentService } from './commands/CreateQuickInventoryAdjustment.service';
import { EditQuickInventoryAdjustmentService } from './commands/EditQuickInventoryAdjustment.service';
import { IInventoryAdjustmentsFilter } from './types/InventoryAdjustments.types';
import { InventoryAdjustment } from './models/InventoryAdjustment';
import { GetInventoryAdjustmentService } from './queries/GetInventoryAdjustment.service';
import { GetInventoryAdjustmentsService } from './queries/GetInventoryAdjustments.service';
import { CreateQuickInventoryAdjustmentDto } from './dtos/CreateQuickInventoryAdjustment.dto';
import { EditQuickInventoryAdjustmentDto } from './dtos/EditQuickInventoryAdjustment.dto';

@Injectable()
export class InventoryAdjustmentsApplicationService {
  constructor(
    private readonly createQuickInventoryAdjustmentService: CreateQuickInventoryAdjustmentService,
    private readonly editQuickInventoryAdjustmentService: EditQuickInventoryAdjustmentService,
    private readonly deleteInventoryAdjustmentService: DeleteInventoryAdjustmentService,
    private readonly publishInventoryAdjustmentService: PublishInventoryAdjustmentService,
    private readonly getInventoryAdjustmentService: GetInventoryAdjustmentService,
    private readonly getInventoryAdjustmentsService: GetInventoryAdjustmentsService,
  ) {}

  /**
   * Retrieves the inventory adjustment transaction.
   * @param {number} inventoryAdjustmentId - Inventory adjustment id.
   * @returns {Promise<InventoryAdjustment>}
   */
  public async getInventoryAdjustment(
    inventoryAdjustmentId: number,
  ): Promise<InventoryAdjustment> {
    return this.getInventoryAdjustmentService.getInventoryAdjustment(
      inventoryAdjustmentId,
    );
  }

  /**
   * Creates a quick inventory adjustment transaction.
   * @param {IQuickInventoryAdjustmentDTO} quickAdjustmentDTO - Quick inventory adjustment DTO.
   */
  public async createQuickInventoryAdjustment(
    quickAdjustmentDTO: CreateQuickInventoryAdjustmentDto,
    trx?: Knex.Transaction,
  ): Promise<InventoryAdjustment> {
    return this.createQuickInventoryAdjustmentService.createQuickAdjustment(
      quickAdjustmentDTO,
      trx,
    );
  }

  /**
   * Edits the quick inventory adjustment transaction.
   * @param {number} inventoryAdjustmentId - Inventory adjustment id.
   * @param {EditQuickInventoryAdjustmentDto} quickAdjustmentDTO - Quick inventory adjustment DTO.
   */
  public async editQuickInventoryAdjustment(
    inventoryAdjustmentId: number,
    quickAdjustmentDTO: EditQuickInventoryAdjustmentDto,
  ): Promise<InventoryAdjustment> {
    return this.editQuickInventoryAdjustmentService.editQuickAdjustment(
      inventoryAdjustmentId,
      quickAdjustmentDTO,
    );
  }

  /**
   * Deletes the inventory adjustment transaction.
   * @param {number} inventoryAdjustmentId - Inventory adjustment id.
   */
  public async deleteInventoryAdjustment(
    inventoryAdjustmentId: number,
  ): Promise<void> {
    return this.deleteInventoryAdjustmentService.deleteInventoryAdjustment(
      inventoryAdjustmentId,
    );
  }

  /**
   * Publishes the inventory adjustment transaction.
   * @param {number} inventoryAdjustmentId - Inventory adjustment id.
   */
  public async publishInventoryAdjustment(
    inventoryAdjustmentId: number,
  ): Promise<void> {
    return this.publishInventoryAdjustmentService.publishInventoryAdjustment(
      inventoryAdjustmentId,
    );
  }

  /**
   * Retrieves the inventory adjustments paginated list.
   * @param {IInventoryAdjustmentsFilter} adjustmentsFilter - Inventory adjustments filter.
   */
  public async getInventoryAdjustments(filterDTO: IInventoryAdjustmentsFilter) {
    return this.getInventoryAdjustmentsService.getInventoryAdjustments(
      filterDTO,
    );
  }
}
