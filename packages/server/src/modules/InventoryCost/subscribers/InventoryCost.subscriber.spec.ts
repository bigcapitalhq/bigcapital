import * as moment from 'moment-timezone';
import { InventoryCostSubscriber } from './InventoryCost.subscriber';

describe('InventoryCostSubscriber', () => {
  afterEach(() => {
    moment.tz.setDefault();
  });

  it.each(['UTC', 'Africa/Tripoli', 'America/New_York'])(
    'recalculates costs from the day of the deleted transactions in %s',
    async (timezone) => {
      moment.tz.setDefault(timezone);

      const scheduleComputeCostByItemsIds = jest.fn();
      const subscriber = new InventoryCostSubscriber(
        { scheduleComputeCostByItemsIds } as any,
        {} as any,
        {} as any,
        {} as any,
      );
      await subscriber.handleScheduleItemsCostOnInventoryTransactionsDeleted({
        transactionType: 'Bill',
        oldInventoryTransactions: [{ itemId: 1, date: '2026-01-02' }],
      } as any);
      // The job is scheduled once the transaction settles.
      await new Promise(setImmediate);

      const [itemsIds, startingDate] =
        scheduleComputeCostByItemsIds.mock.calls[0];

      expect(itemsIds).toEqual([1]);
      expect(moment(startingDate).format('YYYY-MM-DD HH:mm')).toBe(
        '2026-01-02 00:00',
      );
    },
  );
});
