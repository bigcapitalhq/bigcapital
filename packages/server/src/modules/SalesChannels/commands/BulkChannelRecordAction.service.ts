import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { isPosted, revision } from '../utils/ChannelRecordReview.utils';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import { GetActiveChannelStoreService } from '../queries/GetActiveChannelStore.service';
import type { ChannelBulkActionDto } from '../SalesChannel.dto';
import { actionAudit } from '../utils/channelActionAudit';

@Injectable()
export class BulkChannelRecordActionService {
  /**
   * Uses the current operator and organization settings for exclusion decisions.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    private readonly cls: ClsService,
    private readonly stores: GetActiveChannelStoreService,
    private readonly mappings: ChannelMappingsService,
  ) {}

  /**
   * Validates the entire selection under lock before changing any order's exclusion state.
   */
  async bulkAction(body: ChannelBulkActionDto, connector: ChannelConnector) {
    const revisions = new Map<number, string>();
    for (const { id, revision } of body.records) revisions.set(id, revision);
    const excluded = body.action === 'exclude';
    const store = await this.salesChannelRecordModel().transaction(
      /**
       * Lock the store first, as with syncing and posting, then update all reviewed rows together.
       */
      async (trx) => {
        const store = await this.stores.activeStore(
          connector.provider,
          body.channelId,
          trx,
        );
        const selection = this.salesChannelRecordModel()
          .query(trx)
          .where({ channelId: store.id, previewId: store.previewId })
          .whereIn('id', [...revisions.keys()]);
        const rows = await selection
          .clone()
          .select(
            'id',
            'snapshot',
            'excluded',
            'invoiceId',
            'paymentId',
            'paymentClaim',
            'postedHash',
            'decisionVersion',
          )
          .orderBy('id')
          .forUpdate();
        if (rows.length !== body.records.length)
          throw new ConflictException(
            'Some orders are no longer in the displayed list. Refresh and try again.',
          );
        const context = await this.mappings.organizationSettings();
        for (const row of rows) {
          if (isPosted(row))
            throw new ConflictException('Posted sales cannot be excluded.');
          if (
            !!row.excluded === excluded ||
            revision(store, row, context) !== revisions.get(row.id)
          )
            throw new ConflictException(
              'The selected orders have changed. Review your selection and try again.',
            );
        }
        await selection.clone().patch({ ...actionAudit(this.cls), excluded });
        await selection.increment('decisionVersion', 1);
        return store;
      },
    );
    if (!excluded && store.autoPostBy)
      await connector.requestAutoPost?.(store.id, {
        recordIds: [...revisions.keys()],
      });
    return store.id;
  }
}
