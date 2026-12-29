import { Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { isEmpty } from 'lodash';
import { ValidateWarehouseExistance } from './ValidateWarehouseExistance';
import { WarehousesSettings } from '../WarehousesSettings';

interface IWarehouseTransactionDTO {
  warehouseId?: number | null;
  entries?: { warehouseId?: number | null }[];
}

@Injectable()
export class WarehousesDTOValidators {
  constructor(
    private readonly validateWarehouseExistanceService: ValidateWarehouseExistance,
    private readonly warehousesSettings: WarehousesSettings,
  ) {}

  /**
   * Validates the warehouse existance of sale invoice transaction.
   * @param {IWarehouseTransactionDTO} DTO
   */
  public validateDTOWarehouseExistance = async (
    DTO: IWarehouseTransactionDTO,
    trx?: Knex.Transaction,
  ) => {
    // Validates the sale invoice warehouse id existance.
    this.validateWarehouseExistanceService.validateWarehouseIdExistance(
      DTO,
      DTO.entries,
    );
    // Validate the sale invoice warehouse existance on the storage.
    if (DTO.warehouseId) {
      await this.validateWarehouseExistanceService.validateWarehouseExistance(
        DTO.warehouseId,
        trx,
      );
    }
    // Validate the sale invoice entries warehouses existance on the storage.
    if (!isEmpty(DTO.entries)) {
      await this.validateWarehouseExistanceService.validateItemEntriesWarehousesExistance(
        DTO.entries,
        trx,
      );
    }
  };

  /**
   * Validates the transaction and its entries when multiple warehouses are active.
   * @param {IWarehouseTransactionDTO} saleInvoiceDTO
   * @returns
   */
  public validateDTOWarehouseWhenActive = async (
    DTO: IWarehouseTransactionDTO,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    const isActive = await this.warehousesSettings.isMultiWarehousesActive(trx);

    // Can't continue if the multi-warehouses feature is inactive.
    if (!isActive) return;

    return this.validateDTOWarehouseExistance(DTO, trx);
  };
}
