import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { Knex } from 'knex';
import { events } from '@/common/events/events';
import type {
  IBillPaymentEventCreatedPayload,
  IBillPaymentEventDeletedPayload,
} from '@/modules/BillPayments/types/BillPayments.types';
import type {
  IBillCreatedPayload,
  IBIllEventDeletedPayload,
} from '@/modules/Bills/Bills.types';
import type {
  IRefundCreditNoteCreatedPayload,
  IRefundCreditNoteDeletedPayload,
} from '@/modules/CreditNoteRefunds/types/CreditNoteRefunds.types';
import type {
  ICreditNoteCreatedPayload,
  ICreditNoteDeletedPayload,
} from '@/modules/CreditNotes/types/CreditNotes.types';
import type {
  IExpenseCreatedPayload,
  IExpenseEventDeletePayload,
} from '@/modules/Expenses/interfaces/Expenses.interface';
import type {
  IInventoryAdjustmentEventCreatedPayload,
  IInventoryAdjustmentEventDeletedPayload,
} from '@/modules/InventoryAdjutments/types/InventoryAdjustments.types';
import type {
  IManualJournalEventCreatedPayload,
  IManualJournalEventDeletedPayload,
} from '@/modules/ManualJournals/types/ManualJournals.types';
import type {
  IPaymentReceivedCreatedPayload,
  IPaymentReceivedDeletedPayload,
} from '@/modules/PaymentReceived/types/PaymentReceived.types';
import type {
  ISaleEstimateCreatedPayload,
  ISaleEstimateDeletedPayload,
} from '@/modules/SaleEstimates/types/SaleEstimates.types';
import type {
  ISaleInvoiceCreatedPayload,
  ISaleInvoiceDeletedPayload,
} from '@/modules/SaleInvoices/SaleInvoice.types';
import type {
  ISaleReceiptCreatedPayload,
  ISaleReceiptEventDeletedPayload,
} from '@/modules/SaleReceipts/types/SaleReceipts.types';
import type {
  IVendorCreditCreatedPayload,
  IVendorCreditDeletedPayload,
} from '@/modules/VendorCredit/types/VendorCredit.types';
import type {
  IRefundVendorCreditCreatedPayload,
  IRefundVendorCreditDeletedPayload,
} from '@/modules/VendorCreditsRefund/types/VendorCreditRefund.types';
import type {
  IWarehouseTransferCreated,
  IWarehouseTransferDeletedPayload,
} from '@/modules/Warehouses/Warehouse.types';
import { FreeTransactionUsageService } from '../access/FreeTransactionUsage.service';

@Injectable()
export class TrackFinancialTransactions {
  /**
   * Shares the document counter with all writers in the tenant transaction.
   */
  constructor(private readonly usage: FreeTransactionUsageService) {}

  /**
   * Groups all imported rows so a rejected allowance rolls back the entire import.
   */
  @OnEvent(events.import.onProcessing, { suppressErrors: false })
  onImportStarted({ trx }: { trx: Knex.Transaction }): void {
    this.usage.beginBatch(trx);
  }

  /**
   * Applies usage outside the importer's per-row error handling, skipping previews.
   */
  @OnEvent(events.import.onProcessed, { suppressErrors: false })
  onImportProcessed({
    trx,
    preview,
  }: {
    trx: Knex.Transaction;
    preview: boolean;
  }): Promise<void> {
    return this.usage.finishBatch(trx, preview);
  }

  /**
   * Checks Cloud access on edits without charging for documents saved before the allowance began.
   */
  @OnEvent(events.saleInvoice.onEdited, { suppressErrors: false })
  @OnEvent(events.saleEstimate.onEdited, { suppressErrors: false })
  @OnEvent(events.saleReceipt.onEdited, { suppressErrors: false })
  @OnEvent(events.paymentReceive.onEdited, { suppressErrors: false })
  @OnEvent(events.creditNote.onEdited, { suppressErrors: false })
  @OnEvent(events.bill.onEdited, { suppressErrors: false })
  @OnEvent(events.billPayment.onEdited, { suppressErrors: false })
  @OnEvent(events.expenses.onEdited, { suppressErrors: false })
  @OnEvent(events.vendorCredit.onEdited, { suppressErrors: false })
  @OnEvent(events.manualJournals.onEdited, { suppressErrors: false })
  @OnEvent(events.inventoryAdjustment.onEdited, { suppressErrors: false })
  @OnEvent(events.warehouseTransfer.onEdited, { suppressErrors: false })
  onEdited({ trx }: { trx?: Knex.Transaction }): Promise<void> {
    return this.usage.trackEdit(trx);
  }

  /**
   * Tracks a new invoice once regardless of line count.
   */
  @OnEvent(events.saleInvoice.onCreated, { suppressErrors: false })
  onInvoice({ trx, saleInvoice }: ISaleInvoiceCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'SaleInvoice', saleInvoice.id);
  }

  /**
   * Releases the deleted invoice without affecting its payments.
   */
  @OnEvent(events.saleInvoice.onDeleted, { suppressErrors: false })
  onInvoiceDeleted({
    trx,
    saleInvoiceId,
  }: ISaleInvoiceDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'SaleInvoice', saleInvoiceId);
  }

  /**
   * Tracks the estimate independently of any invoice created from it.
   */
  @OnEvent(events.saleEstimate.onCreated, { suppressErrors: false })
  onEstimate({
    trx,
    saleEstimate,
  }: ISaleEstimateCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'SaleEstimate', saleEstimate.id);
  }

  /**
   * Releases only the estimate when an invoice was created from it.
   */
  @OnEvent(events.saleEstimate.onDeleted, { suppressErrors: false })
  onEstimateDeleted({
    trx,
    saleEstimateId,
  }: ISaleEstimateDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'SaleEstimate', saleEstimateId);
  }

  /**
   * Tracks each sales receipt once across all its lines.
   */
  @OnEvent(events.saleReceipt.onCreated, { suppressErrors: false })
  onReceipt({ trx, saleReceipt }: ISaleReceiptCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'SaleReceipt', saleReceipt.id);
  }

  /**
   * Releases the receipt once across all deleted lines.
   */
  @OnEvent(events.saleReceipt.onDeleted, { suppressErrors: false })
  onReceiptDeleted({
    trx,
    saleReceiptId,
  }: ISaleReceiptEventDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'SaleReceipt', saleReceiptId);
  }

  /**
   * Tracks a customer payment independently of its invoice allocations.
   */
  @OnEvent(events.paymentReceive.onCreated, { suppressErrors: false })
  onPaymentReceived({
    trx,
    paymentReceive,
  }: IPaymentReceivedCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'PaymentReceive', paymentReceive.id);
  }

  /**
   * Releases the customer payment independently of its invoice allocations.
   */
  @OnEvent(events.paymentReceive.onDeleted, { suppressErrors: false })
  onPaymentReceivedDeleted({
    trx,
    paymentReceiveId,
  }: IPaymentReceivedDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'PaymentReceive', paymentReceiveId);
  }

  /**
   * Tracks each new credit note once.
   */
  @OnEvent(events.creditNote.onCreated, { suppressErrors: false })
  onCreditNote({ trx, creditNote }: ICreditNoteCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'CreditNote', creditNote.id);
  }

  /**
   * Releases the deleted credit note.
   */
  @OnEvent(events.creditNote.onDeleted, { suppressErrors: false })
  onCreditNoteDeleted({
    trx,
    creditNoteId,
  }: ICreditNoteDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'CreditNote', creditNoteId);
  }

  /**
   * Tracks each customer refund independently of its parent credit note.
   */
  @OnEvent(events.creditNote.onRefundCreated, { suppressErrors: false })
  onCustomerRefund({
    trx,
    refundCreditNote,
  }: IRefundCreditNoteCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'RefundCreditNote', refundCreditNote.id);
  }

  /**
   * Releases the customer refund using its own identifier.
   */
  @OnEvent(events.creditNote.onRefundDeleted, { suppressErrors: false })
  onCustomerRefundDeleted({
    trx,
    refundCreditId,
  }: IRefundCreditNoteDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'RefundCreditNote', refundCreditId);
  }

  /**
   * Tracks the bill independently of subsequent payments.
   */
  @OnEvent(events.bill.onCreated, { suppressErrors: false })
  onBill({ trx, bill }: IBillCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'Bill', bill.id);
  }

  /**
   * Releases the deleted bill without affecting its payments.
   */
  @OnEvent(events.bill.onDeleted, { suppressErrors: false })
  onBillDeleted({ trx, billId }: IBIllEventDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'Bill', billId);
  }

  /**
   * Tracks one payment even if it settles multiple bills.
   */
  @OnEvent(events.billPayment.onCreated, { suppressErrors: false })
  onBillPayment({
    trx,
    billPayment,
  }: IBillPaymentEventCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'BillPayment', billPayment.id);
  }

  /**
   * Releases one payment regardless of how many bills it settled.
   */
  @OnEvent(events.billPayment.onDeleted, { suppressErrors: false })
  onBillPaymentDeleted({
    trx,
    billPaymentId,
  }: IBillPaymentEventDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'BillPayment', billPaymentId);
  }

  /**
   * Tracks one expense across all its categories.
   */
  @OnEvent(events.expenses.onCreated, { suppressErrors: false })
  onExpense({ trx, expense }: IExpenseCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'Expense', expense.id);
  }

  /**
   * Releases the expense once across all deleted categories.
   */
  @OnEvent(events.expenses.onDeleted, { suppressErrors: false })
  onExpenseDeleted({
    trx,
    expenseId,
  }: IExpenseEventDeletePayload): Promise<void> {
    return this.usage.trackDelete(trx, 'Expense', expenseId);
  }

  /**
   * Tracks each new vendor credit once.
   */
  @OnEvent(events.vendorCredit.onCreated, { suppressErrors: false })
  onVendorCredit({
    trx,
    vendorCredit,
  }: IVendorCreditCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'VendorCredit', vendorCredit.id);
  }

  /**
   * Releases the deleted vendor credit.
   */
  @OnEvent(events.vendorCredit.onDeleted, { suppressErrors: false })
  onVendorCreditDeleted({
    trx,
    vendorCreditId,
  }: IVendorCreditDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'VendorCredit', vendorCreditId);
  }

  /**
   * Identifies a supplier refund by its own id.
   */
  @OnEvent(events.vendorCredit.onRefundCreated, { suppressErrors: false })
  onVendorRefund({
    trx,
    refundVendorCredit,
  }: IRefundVendorCreditCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'RefundVendorCredit', refundVendorCredit.id);
  }

  /**
   * Releases the supplier refund using its own identifier.
   */
  @OnEvent(events.vendorCredit.onRefundDeleted, { suppressErrors: false })
  onVendorRefundDeleted({
    trx,
    refundCreditId,
  }: IRefundVendorCreditDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'RefundVendorCredit', refundCreditId);
  }

  /**
   * Tracks the journal as a whole regardless of the number of entries.
   */
  @OnEvent(events.manualJournals.onCreated, { suppressErrors: false })
  onJournal({
    trx,
    manualJournal,
  }: IManualJournalEventCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'ManualJournal', manualJournal.id);
  }

  /**
   * Releases the journal once across all deleted entries.
   */
  @OnEvent(events.manualJournals.onDeleted, { suppressErrors: false })
  onJournalDeleted({
    trx,
    manualJournalId,
  }: IManualJournalEventDeletedPayload): Promise<void> {
    return this.usage.trackDelete(trx, 'ManualJournal', manualJournalId);
  }

  /**
   * Tracks the source adjustment independently of its generated inventory movements.
   */
  @OnEvent(events.inventoryAdjustment.onQuickCreated, { suppressErrors: false })
  @OnEvent(events.inventoryAdjustment.onCreated, { suppressErrors: false })
  onInventoryAdjustment({
    trx,
    inventoryAdjustment,
  }: IInventoryAdjustmentEventCreatedPayload): Promise<void> {
    return this.usage.track(trx, 'InventoryAdjustment', inventoryAdjustment.id);
  }

  /**
   * Releases both quick and standard inventory adjustments on deletion.
   */
  @OnEvent(events.inventoryAdjustment.onDeleted, { suppressErrors: false })
  onInventoryAdjustmentDeleted({
    trx,
    inventoryAdjustmentId,
  }: IInventoryAdjustmentEventDeletedPayload): Promise<void> {
    return this.usage.trackDelete(
      trx,
      'InventoryAdjustment',
      inventoryAdjustmentId,
    );
  }

  /**
   * Groups both sides of a warehouse transfer under the same transfer id.
   */
  @OnEvent(events.warehouseTransfer.onCreated, { suppressErrors: false })
  onWarehouseTransfer({
    trx,
    warehouseTransfer,
  }: IWarehouseTransferCreated): Promise<void> {
    return this.usage.track(trx, 'WarehouseTransfer', warehouseTransfer.id);
  }

  /**
   * Uses the original transfer to release both sides together.
   */
  @OnEvent(events.warehouseTransfer.onDeleted, { suppressErrors: false })
  onWarehouseTransferDeleted({
    trx,
    oldWarehouseTransfer,
  }: IWarehouseTransferDeletedPayload): Promise<void> {
    return this.usage.trackDelete(
      trx,
      'WarehouseTransfer',
      oldWarehouseTransfer.id,
    );
  }
}
