import { Injectable } from '@nestjs/common';
import { events } from '@/common/events/events';
import { IWarehouseTransferCreated } from '../../Warehouses/Warehouse.types';
import { WarehouseTransferAutoIncrement } from '../commands/WarehouseTransferAutoIncrement';
import { OnEvent } from '@nestjs/event-emitter';

@Injectable()
export class WarehouseTransferAutoIncrementSubscriber {
  constructor(
    private readonly warehouseTransferAutoIncrement: WarehouseTransferAutoIncrement,
  ) {}

  /**
   * Advances the transfer number in the transaction that created the transfer.
   * @param {IWarehouseTransferCreated} payload - Created transfer event.
   */
  @OnEvent(events.warehouseTransfer.onCreated, { suppressErrors: false })
  async incrementTransferAutoIncrementOnCreated({
    trx,
  }: IWarehouseTransferCreated) {
    await this.warehouseTransferAutoIncrement.incrementNextTransferNumber(trx);
  }
}
