import { Test } from '@nestjs/testing';
import { I18nService } from 'nestjs-i18n';
import { InventoryTransaction } from '@/modules/InventoryCost/models/InventoryTransaction';
import { Item } from '@/modules/Items/models/Item';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { FinancialSheetMeta } from '../../common/FinancialSheetMeta';
import { getInventoryItemDetailsDefaultQuery } from './constant';
import { InventoryDetailsService } from './InventoryItemDetails.service';
import { InventoryDetailsMetaInjectable } from './InventoryItemDetailsMeta';
import { InventoryItemDetailsRepository } from './InventoryItemDetailsRepository';

/** Checks that a second report can finish while the first awaits metadata. */
it('InventoryDetailsService keeps overlapping reports independent', async () => {
  const metadata = { baseCurrency: 'USD', dateFormat: 'YYYY-MM-DD' };
  const meta = jest.fn().mockResolvedValue(metadata);
  const itemQuery = jest.fn();
  const query = jest.fn();
  const moduleRef = await Test.createTestingModule({
    providers: [
      InventoryDetailsService,
      InventoryItemDetailsRepository,
      InventoryDetailsMetaInjectable,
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
        provide: InventoryTransaction.name,
        useValue: jest.fn().mockReturnValue({ query }),
      },
    ],
  }).compile();
  const service = moduleRef.get(InventoryDetailsService);
  const defaults = getInventoryItemDetailsDefaultQuery();
  const a = {
    ...defaults,
    fromDate: '2026-01-03',
    toDate: '2026-01-04',
    itemsIds: [1],
    branchesIds: [3],
    warehousesIds: [5],
  };
  const b = {
    ...defaults,
    fromDate: '2025-12-31',
    toDate: '2026-01-01',
    itemsIds: [2],
    branchesIds: [4],
    warehousesIds: [6],
  };

  /** Supplies the model results for one report and checks its query and values. */
  async function report(
    filter: typeof defaults,
    quantity: number,
    rate: number,
  ) {
    const [id] = filter.itemsIds;
    itemQuery.mockReturnValueOnce(Item.query().resolve([{ id }]));
    const opening = InventoryTransaction.query().resolve([]);
    const period = InventoryTransaction.query().resolve([
      { itemId: id, direction: 'IN', date: filter.toDate, quantity, rate },
    ]);
    jest.spyOn(opening, 'withGraphFetched').mockReturnThis();
    jest.spyOn(period, 'withGraphFetched').mockReturnThis();
    query
      .mockReturnValueOnce(InventoryTransaction.query())
      .mockReturnValueOnce(opening)
      .mockReturnValueOnce(period);
    const result = await service.inventoryDetails(filter);
    expect(result).toMatchObject({
      query: filter,
      data: [
        {
          id,
          children: [
            {
              date: { formattedDate: filter.toDate },
              quantity: { number: quantity },
              rate: { number: rate },
              total: { number: quantity * rate },
            },
            {
              quantity: { number: quantity },
              value: { number: quantity * rate },
            },
          ],
        },
      ],
      meta: {
        formattedFromDate: filter.fromDate,
        formattedToDay: filter.toDate,
      },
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
