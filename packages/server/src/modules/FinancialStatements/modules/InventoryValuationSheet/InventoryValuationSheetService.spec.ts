import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { I18nService } from 'nestjs-i18n';
import { InventoryCostLotTracker } from '@/modules/InventoryCost/models/InventoryCostLotTracker';
import { Item } from '@/modules/Items/models/Item';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { FinancialSheetMeta } from '../../common/FinancialSheetMeta';
import { IInventoryValuationReportQuery } from './InventoryValuationSheet.types';
import { getInventoryValuationDefaultQuery } from './_constants';
import { InventoryValuationSheetService } from './InventoryValuationSheetService';
import { InventoryValuationMetaInjectable } from './InventoryValuationSheetMeta';
import { InventoryValuationSheetRepository } from './InventoryValuationSheetRepository';

/** Checks that a second report can finish while the first awaits metadata. */
it('InventoryValuationSheetService keeps overlapping reports independent', async () => {
  const metadata = { baseCurrency: 'USD', dateFormat: 'YYYY-MM-DD' };
  const meta = jest.fn().mockResolvedValue(metadata);
  const itemQuery = jest.fn();
  const query = jest.fn();
  const moduleRef = await Test.createTestingModule({
    providers: [
      InventoryValuationSheetService,
      InventoryValuationSheetRepository,
      InventoryValuationMetaInjectable,
      EventEmitter2,
      { provide: FinancialSheetMeta, useValue: { meta } },
      { provide: I18nService, useValue: { t: jest.fn() } },
      {
        provide: TenancyContext,
        useValue: { getTenantMetadata: jest.fn().mockResolvedValue(metadata) },
      },
      {
        provide: Item.name,
        useValue: jest.fn().mockReturnValue({ query: itemQuery }),
      },
      {
        provide: InventoryCostLotTracker.name,
        useValue: jest.fn().mockReturnValue({ query }),
      },
    ],
  }).compile();
  const service = moduleRef.get(InventoryValuationSheetService);
  const defaults =
    getInventoryValuationDefaultQuery() as IInventoryValuationReportQuery;
  const a = {
    ...defaults,
    asDate: '2026-01-04',
    itemsIds: [1],
    branchesIds: [3],
    warehousesIds: [5],
  };
  const b = {
    ...defaults,
    asDate: '2026-01-01',
    itemsIds: [2],
    branchesIds: [4],
    warehousesIds: [6],
  };

  /** Supplies the model results for one report and checks its query and values. */
  async function report(
    filter: IInventoryValuationReportQuery,
    quantity: number,
    rate: number,
  ) {
    const [id] = filter.itemsIds;
    itemQuery.mockReturnValueOnce(Item.query().resolve([{ id }]));
    query
      .mockReturnValueOnce(
        InventoryCostLotTracker.query().resolve([
          { itemId: id, quantity, cost: quantity * rate },
        ]),
      )
      .mockReturnValueOnce(InventoryCostLotTracker.query().resolve([]));
    const result = await service.inventoryValuationSheet(filter);
    expect(result).toMatchObject({
      query: filter,
      data: {
        items: [{ id, quantity, average: rate, valuation: quantity * rate }],
        total: { quantity, valuation: quantity * rate },
      },
      meta: { formattedAsDate: filter.asDate },
    });
    return result;
  }

  const first = await report(a, 8, 14);
  const second = await report(b, 10, 10);
  meta.mockImplementationOnce(
    /** Finishes B before returning A's metadata. */
    async () => {
      expect(await report(b, 10, 10)).toEqual(second);
      return metadata;
    },
  );
  expect(await report(a, 8, 14)).toEqual(first);
  expect(meta).toHaveBeenCalledTimes(4);
});
