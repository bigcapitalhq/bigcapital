import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { VendorGLEntriesStorage } from '../VendorGLEntriesStorage';
import {
  IVendorEventCreatedPayload,
  IVendorEventDeletingPayload,
  IVendorOpeningBalanceEditedPayload,
} from '../types/Vendors.types';

@Injectable()
export class VendorsWriteGLOpeningSubscriber {
  constructor(
    private readonly vendorGLEntriesStorage: VendorGLEntriesStorage,
  ) {}

  /**
   * Writes the open balance journal entries once the vendor created.
   * @param {IVendorEventCreatedPayload} payload -
   */
  @OnEvent(events.vendors.onCreated, { suppressErrors: false })
  public async handleWriteOpeningBalanceEntries({
    vendor,
    trx,
  }: IVendorEventCreatedPayload) {
    // Writes the vendor opening balance journal entries.
    if (vendor.openingBalance) {
      await this.vendorGLEntriesStorage.writeVendorOpeningBalance(
        vendor.id,
        trx,
      );
    }
  }

  /**
   * Reverses the opening balance while the ledger can still read the vendor.
   * @param {IVendorEventDeletingPayload} payload -
   */
  @OnEvent(events.vendors.onDeleting, { suppressErrors: false })
  public async handleRevertOpeningBalanceEntries({
    vendorId,
    trx,
  }: IVendorEventDeletingPayload) {
    await this.vendorGLEntriesStorage.revertVendorOpeningBalance(vendorId, trx);
  }

  /**
   * Handles the rewrite opening balance entries once opening balance changed.
   * @param {IVendorOpeningBalanceEditedPayload} payload -
   */
  @OnEvent(events.vendors.onOpeningBalanceChanged, { suppressErrors: false })
  public async handleRewriteOpeningEntriesOnChanged({
    vendor,
    trx,
  }: IVendorOpeningBalanceEditedPayload) {
    if (vendor.openingBalance) {
      await this.vendorGLEntriesStorage.rewriteVendorOpeningBalance(
        vendor.id,
        trx,
      );
    } else {
      await this.vendorGLEntriesStorage.revertVendorOpeningBalance(
        vendor.id,
        trx,
      );
    }
  }
}
