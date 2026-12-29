import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { events } from '@/common/events/events';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { CommandTaxRatesValidators } from '@/modules/TaxRates/commands/CommandTaxRatesValidator.service';
import { TaxRateModel } from '@/modules/TaxRates/models/TaxRate.model';
import { SaleInvoiceTaxRateValidateSubscriber } from '@/modules/TaxRates/subscribers/SaleInvoiceTaxRateValidateSubscriber';
import { ValidateWarehouseExistance } from '@/modules/Warehouses/Integrations/ValidateWarehouseExistance';
import { WarehousesDTOValidators } from '@/modules/Warehouses/Integrations/WarehousesDTOValidators';
import { Warehouse } from '@/modules/Warehouses/models/Warehouse.model';
import { SaleInvoicesWarehousesValidateSubscriber } from '@/modules/Warehouses/subscribers/Validators/Sales/SaleInvoicesWarehousesSubscriber';
import { WarehousesSettings } from '@/modules/Warehouses/WarehousesSettings';

/** Checks validation through the same parallel event handlers as the invoice commands. */
describe('Invoice validation subscribers', () => {
  let moduleRef: TestingModule;
  const warehouseQuery = jest.fn().mockReturnValue({
    findById: jest.fn().mockResolvedValue(undefined),
    whereIn: jest.fn().mockResolvedValue([]),
  });
  const taxQuery = jest.fn().mockReturnValue({
    whereIn: jest.fn().mockResolvedValue([]),
  });
  const isMultiWarehousesActive = jest.fn();
  const accessible = jest.fn();

  /** Loads the validators with empty model results for the missing references. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        SaleInvoicesWarehousesValidateSubscriber,
        WarehousesDTOValidators,
        ValidateWarehouseExistance,
        SaleInvoiceTaxRateValidateSubscriber,
        CommandTaxRatesValidators,
        {
          provide: Warehouse.name,
          useValue: jest.fn().mockReturnValue({ query: warehouseQuery }),
        },
        {
          provide: TaxRateModel.name,
          useValue: jest.fn().mockReturnValue({ query: taxQuery }),
        },
        { provide: WarehousesSettings, useValue: { isMultiWarehousesActive } },
        { provide: FeaturesManager, useValue: { accessible } },
      ],
    }).compile();
    await moduleRef.init();
  });

  beforeEach(jest.clearAllMocks);

  /** Disposes the validation listeners. */
  afterAll(async () => {
    await moduleRef.close();
  });

  it.each([
    [
      events.saleInvoice.onCreating,
      { warehouseId: 42, entries: [{}] },
      warehouseQuery,
      'WAREHOUSE_ID_NOT_FOUND',
    ],
    [
      events.saleInvoice.onEditing,
      { entries: [{ warehouseId: 42 }] },
      warehouseQuery,
      'WAREHOUSE_ID_NOT_FOUND',
    ],
    [
      events.saleInvoice.onCreating,
      { entries: [{ taxCode: 'missing' }] },
      taxQuery,
      'ITEM_ENTRY_TAX_RATE_CODE_NOT_FOUND',
    ],
    [
      events.saleInvoice.onEditing,
      { entries: [{ taxRateId: 42 }] },
      taxQuery,
      'ITEM_ENTRY_TAX_RATE_ID_NOT_FOUND',
    ],
  ] as const)(
    '%s checks %j inside the invoice transaction',
    /** Rejects the caller with the specific validation error from the enabled feature. */
    async (event, saleInvoiceDTO, query, errorType) => {
      const trx = { id: Symbol(event) };
      isMultiWarehousesActive.mockResolvedValue(query === warehouseQuery);
      accessible.mockResolvedValue(query === taxQuery);

      await expect(
        moduleRef.get(EventEmitter2).emitAsync(event, { saleInvoiceDTO, trx }),
      ).rejects.toMatchObject({ errorType });
      expect(query).toHaveBeenCalledWith(trx);
    },
  );
});
