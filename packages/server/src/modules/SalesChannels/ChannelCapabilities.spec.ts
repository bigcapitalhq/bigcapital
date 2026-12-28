import { BadRequestException, ConflictException } from '@nestjs/common';
import { testConnector } from '../../../test/_utils/testConnector';
import type { OrderSnapshot } from './ChannelOrderPreview';
import { SaveChannelPreviewService } from './commands/SaveChannelPreview.service';
import { SalesChannel } from './models/SalesChannel';
import { SalesChannelRecord } from './models/SalesChannelRecord';
import { GetAutoPostStoreService } from './queries/GetAutoPostStore.service';
import { reviewedOrder } from './utils/ChannelRecordReview.utils';

/** Reject an incorrectly routed batch before reading a catalog or taking a tenant lock. */
it('does not allow a connector to save another provider’s preview', async () => {
  const model = jest.fn();
  const writer = new SaveChannelPreviewService(
    model,
    null,
    null,
    null,
    null,
    null,
  );
  const connector = testConnector('another-store');
  const load = jest.fn();
  const store = Object.assign(new SalesChannel(), {
    provider: testConnector('test-store').provider,
    productTrackingEnabled: true,
  });
  await expect(
    writer.savePreview(store, [{ orderId: '1' } as OrderSnapshot], {
      ...connector,
      capabilities: { ...connector.capabilities, productTracking: true },
      products: { load },
    }),
  ).rejects.toBeInstanceOf(ConflictException);
  expect(load).not.toHaveBeenCalled();
  expect(model).not.toHaveBeenCalled();
});

/** A stored opt-in cannot enable tracking when the adapter has no catalog. */
it('rejects unsupported tracking before starting a sync transaction', async () => {
  const model = jest.fn();
  const writer = new SaveChannelPreviewService(
    model,
    null,
    null,
    null,
    null,
    null,
  );
  const connector = testConnector('another-store');
  const store = Object.assign(new SalesChannel(), {
    provider: connector.provider,
    productTrackingEnabled: true,
  });
  await expect(writer.savePreview(store, [], connector)).rejects.toBeInstanceOf(
    BadRequestException,
  );
  expect(model).not.toHaveBeenCalled();
});

/** Previously queued jobs cannot post for an order-only connector. */
it('skips automatic posting when the connector does not support it', async () => {
  const model = jest.fn();
  const stores = new GetAutoPostStoreService(model);
  await expect(
    stores.autoPostStore(7, testConnector('another-store')),
  ).resolves.toBeUndefined();
  expect(model).not.toHaveBeenCalled();
});

/** Keep unsupported refunds visible for review without changing the persisted evidence. */
it('blocks refunded orders for a connector without refund support', () => {
  const snapshot = JSON.stringify({ refundTotal: 10, issues: [] });
  const row = Object.assign(new SalesChannelRecord(), { snapshot });
  const { capabilities } = testConnector('test-store');
  const order = reviewedOrder(new SalesChannel(), row, capabilities);
  expect(order.issues).toEqual(['This channel does not support refunds.']);
  expect(row.snapshot).toBe(snapshot);
});
