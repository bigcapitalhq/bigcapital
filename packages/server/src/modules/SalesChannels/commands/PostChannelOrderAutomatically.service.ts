import { Inject, Injectable } from '@nestjs/common';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { canPost } from '../ChannelPayments';
import {
  isPosted,
  reviewedOrder,
  revision,
} from '../utils/ChannelRecordReview.utils';
import { canRefund } from '../ChannelRefunds';
import { ChannelTrackingService } from '../ChannelTracking.service';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import { GetAutoPostStoreService } from '../queries/GetAutoPostStore.service';
import { ApplyChannelRecordActionService } from './ApplyChannelRecordAction.service';

@Injectable()
export class PostChannelOrderAutomaticallyService {
  /**
   * Routes authorized background orders through the manual approval command.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    private readonly stores: GetAutoPostStoreService,
    private readonly mappings: ChannelMappingsService,
    private readonly tracking: ChannelTrackingService,
    private readonly actions: ApplyChannelRecordActionService,
  ) {}

  /**
   * Reauthorize one queued order and let the worker retry failures independently.
   */
  async postAutomatically(
    channelId: number,
    connector: ChannelConnector,
    recordId: number,
    expectedRevision: string,
  ): Promise<void> {
    const store = await this.stores.autoPostStore(channelId, connector);
    if (!store) return;
    const row = await this.salesChannelRecordModel().query().findOne({
      id: recordId,
      channelId,
      previewId: store.previewId,
    });
    if (!row || row.excluded || isPosted(row)) return;
    const context = await this.mappings.organizationSettings();
    if (revision(store, row, context) !== expectedRevision) return;

    await this.tracking.runAs(
      store.autoPostBy,
      canPost,
      /**
       * Reuse the source re-read, revision, locked posting and payment claim of a manual approval.
       */
      async (ability) => {
        const refundsAllowed =
          connector.capabilities.refunds && canRefund(ability);
        if (
          !refundsAllowed &&
          reviewedOrder(store, row, connector.capabilities).refunds?.length
        )
          return;
        await this.actions.act(
          recordId,
          {
            channelId,
            action: 'post',
            revision: expectedRevision,
            confirmed: true,
          },
          connector,
          ability,
        );
      },
    );
  }
}
