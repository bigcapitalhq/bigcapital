import knex from 'knex';
import * as moment from 'moment-timezone';
import { InventoryCostLotTracker } from '../models/InventoryCostLotTracker';
import { InventoryItemOpeningAvgCostService } from './InventoryItemOpeningAvgCost.service';

describe('InventoryItemOpeningAvgCostService', () => {
  afterEach(() => {
    moment.tz.setDefault();
  });

  it.each([
    ['UTC', '2026-01-02T00:00:00.000Z'],
    ['Africa/Tripoli', '2026-01-02T00:00:00.000Z'],
    ['America/New_York', '2026-01-02T05:00:00.000Z'],
  ])(
    'leaves out the whole closing day in %s',
    async (timezone, closingDate) => {
      moment.tz.setDefault(timezone);

      const cutoffs: unknown[] = [];
      const db = knex({ client: 'mysql2' });
      db.client.acquireConnection = async () => ({});
      db.client.releaseConnection = async () => {};
      db.client._query = async (_connection, query) => {
        cutoffs.push(query.bindings[0]);
        return { ...query, response: [[], []] };
      };
      const service = new InventoryItemOpeningAvgCostService((() =>
        InventoryCostLotTracker.bindKnex(db)) as any);

      await service.getOpeningAverageCost(new Date(closingDate), 1);

      expect(cutoffs).toEqual(['2026-01-02', '2026-01-02']);
    },
  );
});
