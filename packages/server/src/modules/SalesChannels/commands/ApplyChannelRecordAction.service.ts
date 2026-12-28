import type { Ability } from '@casl/ability';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import type { ChannelConnector } from '../ChannelConnector';
import { validChannelExternalId } from '../ChannelIdentifiers';
import { ChannelMappingsService } from '../ChannelMappings.service';
import { planOrder, trackedSaleHash } from '../ChannelOrderPreview';
import { canPost } from '../ChannelPayments';
import { ChannelPostingService } from '../ChannelPosting.service';
import { ChannelProductService } from '../ChannelProduct.service';
import {
  isPosted,
  orderPostingStatus,
  reviewedOrder,
  revision,
} from '../utils/ChannelRecordReview.utils';
import { ChannelRefundService } from '../ChannelRefund.service';
import { canRefund } from '../ChannelRefunds';
import { checkVersion, savedMappings } from '../utils/ChannelSettings.utils';
import { ChannelUndoService } from '../ChannelUndo.service';
import { canUndoPosting } from '../utils/ChannelUndo.utils';
import type { SalesChannel } from '../models/SalesChannel';
import { SalesChannelRecord } from '../models/SalesChannelRecord';
import { SalesChannelRefund } from '../models/SalesChannelRefund';
import { GetActiveChannelStoreService } from '../queries/GetActiveChannelStore.service';
import type { ChannelActionDto } from '../SalesChannel.dto';
import { BulkChannelRecordActionService } from './BulkChannelRecordAction.service';
import { actionAudit } from '../utils/channelActionAudit';

@Injectable()
export class ApplyChannelRecordActionService {
  /**
   * Keeps all configuration and posting identities in the active workspace database.
   */
  constructor(
    @Inject(SalesChannelRecord.name)
    private readonly salesChannelRecordModel: TenantModelProxy<
      typeof SalesChannelRecord
    >,

    @Inject(SalesChannelRefund.name)
    private readonly salesChannelRefundModel: TenantModelProxy<
      typeof SalesChannelRefund
    >,

    private readonly cls: ClsService,
    private readonly stores: GetActiveChannelStoreService,
    private readonly mappings: ChannelMappingsService,
    private readonly posting: ChannelPostingService,
    private readonly undo: ChannelUndoService,
    private readonly refunds: ChannelRefundService,
    private readonly products: ChannelProductService,
    private readonly bulkActions: BulkChannelRecordActionService,
  ) {}

  /**
   * Applies a reviewed order decision while protecting the provider's source and payment identities.
   */
  async act(
    id: number,
    body: ChannelActionDto,
    connector: ChannelConnector,
    ability: Ability,
  ) {
    if (
      body.refundId !== undefined &&
      !validChannelExternalId(body.refundId, connector.rules.refundKey)
    )
      throw new BadRequestException(
        'Select a refund from the current sales channel.',
      );
    if (body.action === 'post' && !canPost(ability))
      throw new ForbiddenException(
        'Creating invoices and payments requires both permissions.',
      );
    if (body.action === 'undo') {
      if (!canUndoPosting(ability, [])) throw new ForbiddenException();
      if (!body.channelId || body.confirmed !== true)
        throw new BadRequestException(
          'Select the store and confirm undoing this posting.',
        );
    }
    if (body.action === 'exclude' || body.action === 'restore')
      return this.bulkActions.bulkAction(
        {
          channelId: body.channelId,
          action: body.action,
          records: [{ id, revision: body.revision }],
        },
        connector,
      );
    const { provider } = connector;
    const store = await this.stores.activeStore(provider, body.channelId);
    const prior = await this.record(store, id);
    if (body.action === 'post' && isPosted(prior)) return store.id;
    if (body.action === 'undo' && !isPosted(prior))
      throw new ConflictException('This order is no longer posted.');
    const refundAction =
      body.action === 'syncRefunds' || body.action === 'confirmRefund';
    if (refundAction && !connector.capabilities.refunds)
      throw new BadRequestException('This channel does not support refunds.');
    if (refundAction && !canRefund(ability))
      throw new ForbiddenException(
        'Creating credits and recording refunds requires both permissions.',
      );
    if (body.action === 'confirmRefund' && (!body.refundDate || !body.refundId))
      throw new BadRequestException(
        'Specify the refund and actual payment date.',
      );
    if (body.confirmed !== true)
      throw new BadRequestException(
        'Confirm the sale or refund before posting.',
      );
    const fresh = await connector.orders.changedOrder(store, prior.orderId);
    await this.salesChannelRecordModel().transaction(
      /**
       * Persist the approval, sale, payment and durable import claim together.
       */
      async (trx) => {
        const current = await this.stores.activeStore(provider, store.id, trx);
        checkVersion(current, store.version);
        const row = await this.record(current, id, trx);
        if (body.action === 'post' && isPosted(row)) return;
        const context = await this.mappings.resolve(
          savedMappings(current),
          connector.rules,
          trx,
        );
        const claims = isPosted(row)
          ? await this.salesChannelRefundModel()
              .query(trx)
              .where({ recordId: row.id })
              .orderBy('id')
              .forUpdate()
          : [];
        if (revision(current, row, context, claims) !== body.revision) {
          // Accept an exact retry only when the selected payment was the sole change.
          const previousClaims =
            body.action === 'confirmRefund' &&
            claims.map(
              /**
               * Reconstruct this claim as it appeared before payment confirmation.
               */
              (claim) =>
                claim.refundId === body.refundId &&
                claim.paymentDate === body.refundDate
                  ? { ...claim, refundPaymentId: null }
                  : claim,
            );
          if (
            !previousClaims ||
            revision(current, row, context, previousClaims) !== body.revision
          )
            throw new ConflictException(
              'This review is out of date. Sync orders again.',
            );
        }
        const snapshot = reviewedOrder(current, row, connector.capabilities);
        if (body.action === 'undo') {
          if (!canUndoPosting(ability, claims)) throw new ForbiddenException();
          if (snapshot.sourceHash !== fresh.sourceHash)
            throw new ConflictException(
              'The store order changed. Sync orders and review the posting again.',
            );
          await this.undo.undo(trx, row, snapshot, claims, connector, context);
          await this.salesChannelRecordModel()
            .query(trx)
            .where({ id, channelId: current.id })
            .patch({
              ...actionAudit(this.cls),
              invoiceId: null,
              paymentId: null,
              paymentClaim: null,
              postedHash: null,
              postedDocumentHash: null,
              decisionVersion: row.decisionVersion + 1,
              excluded: true,
            });
          return;
        }
        if (refundAction) {
          if (!row.invoiceId || snapshot.sourceHash !== fresh.sourceHash)
            throw new ConflictException(
              'Sync the order and check its original payment first.',
            );
          const created = await this.refunds.apply(
            trx,
            row,
            snapshot,
            connector,
            body.action === 'confirmRefund'
              ? { refundId: body.refundId, refundDate: body.refundDate }
              : undefined,
          );
          connector.analytics?.refundsSynced(trx, created, 'manual');
          return;
        }
        if (snapshot.refunds?.length && !canRefund(ability))
          throw new ForbiddenException(
            'Creating credits and recording refunds requires both permissions.',
          );
        if (
          row.excluded ||
          snapshot.sourceStatus !== fresh.sourceStatus ||
          snapshot.sourceHash !== fresh.sourceHash ||
          (snapshot.customerId && snapshot.guestHash !== fresh.guestHash)
        )
          throw new ConflictException(
            'The order is excluded or has changed. Sync orders again and review the order.',
          );
        // The register can gain another order without invalidating this order's revision.
        if (snapshot.transactionId) {
          const duplicate = await this.salesChannelRecordModel()
            .query(trx)
            .select('id')
            .where({ channelId: current.id, previewId: current.previewId })
            .whereNot('id', row.id)
            .where(
              this.salesChannelRecordModel().transactionIdExpression(),
              snapshot.transactionId,
            )
            .first();
          if (duplicate)
            throw new ConflictException(
              'Multiple orders share the same payment reference.',
            );
        }
        if (current.productTrackingEnabled)
          context.productItems = await this.products.linkedItems(
            current.id,
            [snapshot],
            'post',
            trx,
          );
        const { issues, sale } = planOrder(
          snapshot,
          context,
          connector.invoiceReference(current.id, row.orderId),
        );
        if (
          orderPostingStatus(connector, snapshot.sourceStatus, issues) !==
          'ready'
        )
          throw new ConflictException(
            issues.join(' ') || 'Waiting for payment confirmation.',
          );
        const paymentClaim = connector.transactionClaim(sale.transactionId);
        if (
          await this.salesChannelRecordModel()
            .query(trx)
            .select('id')
            .findOne({ paymentClaim })
        )
          throw new ConflictException(
            'This payment has already been imported.',
          );
        const links = await this.posting.post(sale, trx);
        const postedDocumentHash = await this.undo.documentHash(trx, links);
        const postedHash = current.productTrackingEnabled
          ? trackedSaleHash(snapshot)
          : snapshot.financialHash;
        if (snapshot.refunds?.length) {
          Object.assign(row, links, { postedHash });
          const created = await this.refunds.apply(
            trx,
            row,
            snapshot,
            connector,
          );
          connector.analytics?.refundsSynced(
            trx,
            created,
            this.cls.get('systemActorTenantId') ? 'automatic' : 'manual',
          );
        }
        await this.salesChannelRecordModel()
          .query(trx)
          .where({ id, channelId: current.id })
          .patch({
            ...actionAudit(this.cls),
            ...links,
            paymentClaim,
            postedHash,
            postedDocumentHash,
            decisionVersion: row.decisionVersion + 1,
          });
        connector.analytics?.orderImported(trx);
      },
    );
    return store.id;
  }

  /**
   * Finds an order in the current preview only, optionally locking its posting claim.
   */
  private async record(
    store: SalesChannel,
    id: number,
    trx?: Knex.Transaction,
  ): Promise<SalesChannelRecord> {
    const query = this.salesChannelRecordModel().query(trx).where({
      channelId: store.id,
      previewId: store.previewId,
      id,
    });
    if (trx) query.forUpdate();
    const row = await query.first();
    if (!row)
      throw new NotFoundException(
        'This order is no longer in the displayed list.',
      );
    return row;
  }
}
