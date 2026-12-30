import type { BankUpdateResolved } from '@/modules/BankingCategorize/types/BankingCategorize.types';
import { Injectable } from '@nestjs/common';
import type { ChannelPostingUndone } from '@/modules/SalesChannels/ChannelUndo.service';
import { OnEvent } from '@nestjs/event-emitter';
import { Knex } from 'knex';
import { events } from '@/common/events/events';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { AuditLogService } from '../AuditLog.service';
import {
  IBillCreatedPayload,
  IBillEditedPayload,
  IBIllEventDeletedPayload,
  IBillOpenedPayload,
} from '@/modules/Bills/Bills.types';
import {
  ISaleInvoiceCreatedPayload,
  ISaleInvoiceEditedPayload,
  ISaleInvoiceDeletedPayload,
  ISaleInvoiceEventDeliveredPayload,
  ISaleInvoiceWrittenOffCanceledPayload,
  ISaleInvoiceWriteoffCreatePayload,
} from '@/modules/SaleInvoices/SaleInvoice.types';
import {
  ISaleReceiptCreatedPayload,
  ISaleReceiptEditedPayload,
  ISaleReceiptEventDeletedPayload,
} from '@/modules/SaleReceipts/types/SaleReceipts.types';
import {
  IPaymentReceivedCreatedPayload,
  IPaymentReceivedEditedPayload,
  IPaymentReceivedDeletedPayload,
} from '@/modules/PaymentReceived/types/PaymentReceived.types';
import {
  IBillPaymentEventCreatedPayload,
  IBillPaymentEventEditedPayload,
  IBillPaymentEventDeletedPayload,
} from '@/modules/BillPayments/types/BillPayments.types';
import {
  IExpenseCreatedPayload,
  IExpenseEventEditPayload,
  IExpenseEventDeletePayload,
  IExpenseEventPublishedPayload,
} from '@/modules/Expenses/Expenses.types';
import {
  ICreditNoteCreatedPayload,
  ICreditNoteEditedPayload,
  ICreditNoteDeletedPayload,
  ICreditNoteOpenedPayload,
} from '@/modules/CreditNotes/types/CreditNotes.types';
import {
  IVendorCreditCreatedPayload,
  IVendorCreditEditedPayload,
  IVendorCreditDeletedPayload,
  IVendorCreditOpenedPayload,
} from '@/modules/VendorCredit/types/VendorCredit.types';
import {
  IManualJournalEventCreatedPayload,
  IManualJournalEventEditedPayload,
  IManualJournalEventDeletedPayload,
  IManualJournalEventPublishedPayload,
} from '@/modules/ManualJournals/types/ManualJournals.types';
import {
  ICommandCashflowCreatedPayload,
  ICommandCashflowDeletedPayload,
  ICashflowTransactionCategorizedPayload,
} from '@/modules/BankingTransactions/types/BankingTransactions.types';
import {
  IAccountEventCreatedPayload,
  IAccountEventDeletedPayload,
  IAccountEventActivatedPayload,
} from '@/interfaces/Account';
import {
  IInventoryAdjustmentEventCreatedPayload,
  IInventoryAdjustmentEventPublishedPayload,
  IInventoryAdjustmentEventDeletedPayload,
} from '@/modules/InventoryAdjutments/types/InventoryAdjustments.types';
import {
  IWarehouseTransferCreated,
  IWarehouseTransferEditedPayload,
  IWarehouseTransferDeletedPayload,
  IWarehouseTransferInitiatedPayload,
  IWarehouseTransferTransferredPayload,
} from '@/modules/Warehouses/Warehouse.types';
import type { TransactionsLockingChange } from '@/modules/TransactionsLocking/types/TransactionsLocking.types';
import { transactionsLockingMetadata } from '@/modules/AuditLogs/subscribers/transactionsLockingMetadata';
import {
  ISaleEstimateCreatedPayload,
  ISaleEstimateEditedPayload,
  ISaleEstimateDeletedPayload,
} from '@/modules/SaleEstimates/types/SaleEstimates.types';
import { IRefundCreditNoteCreatedPayload } from '@/modules/CreditNoteRefunds/types/CreditNoteRefunds.types';
import { IRefundVendorCreditCreatedPayload } from '@/modules/VendorCreditsRefund/types/VendorCreditRefund.types';
import {
  IItemEventCreatedPayload,
  IItemEventEditedPayload,
  IItemEventDeletedPayload,
  IItemEventActivatedPayload,
  IItemEventInactivatedPayload,
} from '@/interfaces/Item';
import {
  ICustomerEventCreatedPayload,
  ICustomerEventEditedPayload,
  ICustomerEventDeletedPayload,
} from '@/modules/Customers/types/Customers.types';
import {
  IVendorEventCreatedPayload,
  IVendorEventEditedPayload,
  IVendorEventDeletedPayload,
} from '@/modules/Vendors/types/Vendors.types';
import {
  IRoleCreatedPayload,
  IRoleEditedPayload,
  IRoleDeletedPayload,
} from '@/modules/Roles/Roles.types';
import {
  ITaxRateCreatedPayload,
  ITaxRateEditedPayload,
  ITaxRateDeletedPayload,
  ITaxRateActivatedPayload,
} from '@/modules/TaxRates/TaxRates.types';
import {
  IWarehouseCreatedPayload,
  IWarehouseEditedPayload,
  IWarehouseDeletedPayload,
} from '@/modules/Warehouses/Warehouse.types';
import {
  IBranchesActivatedPayload,
  IBranchMarkedAsPrimaryPayload,
} from '@/modules/Branches/Branches.types';
import {
  IItemCategoryCreatedPayload,
  IItemCategoryEditedPayload,
  IItemCategoryDeletedPayload,
} from '@/modules/ItemCategories/ItemCategory.interfaces';
import {
  IBankRuleEventCreatedPayload,
  IBankRuleEventEditedPayload,
  IBankRuleEventDeletedPayload,
} from '@/modules/BankRules/types';
import { IUncategorizedTransactionCreatedEventPayload } from '@/modules/BankingCategorize/types/BankingCategorize.types';
import {
  IPlaidItemCreatedEventPayload,
  IPlaidTransactionsSyncedEventPayload,
  IPlaidWebhookReceivedEventPayload,
} from '@/modules/BankingPlaid/types/BankingPlaid.types';
import {
  IBankTransactionExcludedEventPayload,
  IBankTransactionUnexcludedEventPayload,
} from '@/modules/BankingTransactionsExclude/types/BankTransactionsExclude.types';
import { IBankAccountDisconnectedEventPayload } from '@/modules/BankingAccounts/types/BankAccounts.types';
import {
  IBankTransactionMatchedEventPayload,
  IBankTransactionUnmatchedEventPayload,
} from '@/modules/BankingMatching/types';
import { IPendingTransactionRemovedEventPayload } from '@/modules/BankingTransactions/types/BankingTransactions.types';
import {
  IBankTransactionRecognizedEventPayload,
  IBankTransactionRevertedEventPayload,
} from '@/modules/BankingTranasctionsRegonize/_types';

@Injectable()
export class FinancialAuditLogSubscriber {
  constructor(private readonly auditLog: AuditLogService) {}

  private async write(
    trx: Knex.Transaction | undefined,
    action: string,
    subject: string,
    subjectId: number | null,
    metadata: Record<string, unknown>,
  ) {
    await this.auditLog.record({ trx, action, subject, subjectId, metadata });
  }

  /**
   * Keep the order and all former document identities together after a posting is undone.
   */
  @OnEvent(events.salesChannel.onPostingUndone, { suppressErrors: false })
  async onChannelPostingUndone({
    trx,
    recordId,
    metadata,
  }: ChannelPostingUndone) {
    await this.write(trx, 'reverted', 'SalesChannelRecord', recordId, metadata);
  }

  // --- Bills ---
  @OnEvent(events.bill.onCreated)
  async onBillCreated({ bill, trx }: IBillCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Bill, bill.id, {
      billNumber: bill.billNumber,
      amount: bill.amount,
      currencyCode: bill.currencyCode,
    });
  }

  @OnEvent(events.bill.onEdited)
  async onBillEdited({ bill, trx }: IBillEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.Bill, bill.id, {
      billNumber: bill.billNumber,
      amount: bill.amount,
      currencyCode: bill.currencyCode,
    });
  }

  @OnEvent(events.bill.onDeleted)
  async onBillDeleted({ billId, oldBill, trx }: IBIllEventDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Bill, billId, {
      billNumber: oldBill.billNumber,
    });
  }

  @OnEvent(events.bill.onOpened)
  async onBillOpened({ bill, trx }: IBillOpenedPayload) {
    await this.write(trx, 'opened', AbilitySubject.Bill, bill.id, {
      billNumber: bill.billNumber,
    });
  }

  // --- Sale invoices ---
  @OnEvent(events.saleInvoice.onCreated)
  async onSaleInvoiceCreated({ saleInvoice, trx }: ISaleInvoiceCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.SaleInvoice,
      saleInvoice.id,
      {
        invoiceNumber: saleInvoice.invoiceNo,
        balance: saleInvoice.balance,
        currencyCode: saleInvoice.currencyCode,
      },
    );
  }

  @OnEvent(events.saleInvoice.onEdited)
  async onSaleInvoiceEdited({ saleInvoice, trx }: ISaleInvoiceEditedPayload) {
    await this.write(
      trx,
      'edited',
      AbilitySubject.SaleInvoice,
      saleInvoice.id,
      {
        invoiceNumber: saleInvoice.invoiceNo,
        balance: saleInvoice.balance,
        currencyCode: saleInvoice.currencyCode,
      },
    );
  }

  @OnEvent(events.saleInvoice.onDeleted)
  async onSaleInvoiceDeleted({
    saleInvoiceId,
    oldSaleInvoice,
    trx,
  }: ISaleInvoiceDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.SaleInvoice,
      saleInvoiceId,
      { invoiceNumber: oldSaleInvoice.invoiceNo },
    );
  }

  @OnEvent(events.saleInvoice.onDelivered)
  async onSaleInvoiceDelivered({
    saleInvoice,
    trx,
  }: ISaleInvoiceEventDeliveredPayload) {
    await this.write(
      trx,
      'delivered',
      AbilitySubject.SaleInvoice,
      saleInvoice.id,
      {
        invoiceNumber: saleInvoice.invoiceNo,
      },
    );
  }

  @OnEvent(events.saleInvoice.onWrittenoff)
  async onSaleInvoiceWrittenoff({
    saleInvoice,
    trx,
  }: ISaleInvoiceWriteoffCreatePayload) {
    await this.write(
      trx,
      'writtenoff',
      AbilitySubject.SaleInvoice,
      saleInvoice.id,
      {
        invoiceNumber: saleInvoice.invoiceNo,
      },
    );
  }

  @OnEvent(events.saleInvoice.onWrittenoffCanceled)
  async onSaleInvoiceWrittenoffCanceled({
    saleInvoice,
    trx,
  }: ISaleInvoiceWrittenOffCanceledPayload) {
    await this.write(
      trx,
      'writtenoff_canceled',
      AbilitySubject.SaleInvoice,
      saleInvoice.id,
      { invoiceNumber: saleInvoice.invoiceNo },
    );
  }

  // --- Sale receipts ---
  @OnEvent(events.saleReceipt.onCreated)
  async onSaleReceiptCreated({ saleReceipt, trx }: ISaleReceiptCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.SaleReceipt,
      saleReceipt.id,
      {
        receiptNumber: saleReceipt.receiptNumber,
        amount: saleReceipt.total,
        currencyCode: saleReceipt.currencyCode,
      },
    );
  }

  @OnEvent(events.saleReceipt.onEdited)
  async onSaleReceiptEdited({ saleReceipt, trx }: ISaleReceiptEditedPayload) {
    await this.write(
      trx,
      'edited',
      AbilitySubject.SaleReceipt,
      saleReceipt.id,
      {
        receiptNumber: saleReceipt.receiptNumber,
        amount: saleReceipt.total,
        currencyCode: saleReceipt.currencyCode,
      },
    );
  }

  @OnEvent(events.saleReceipt.onDeleted)
  async onSaleReceiptDeleted({
    saleReceiptId,
    oldSaleReceipt,
    trx,
  }: ISaleReceiptEventDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.SaleReceipt,
      saleReceiptId,
      { receiptNumber: oldSaleReceipt.receiptNumber },
    );
  }

  // --- Payments received ---
  @OnEvent(events.paymentReceive.onCreated)
  async onPaymentReceivedCreated({
    paymentReceive,
    trx,
  }: IPaymentReceivedCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.PaymentReceive,
      paymentReceive.id,
      {
        paymentReceiveNo: paymentReceive.paymentReceiveNo,
        amount: paymentReceive.amount,
        currencyCode: paymentReceive.currencyCode,
      },
    );
  }

  @OnEvent(events.paymentReceive.onEdited)
  async onPaymentReceivedEdited({
    paymentReceive,
    trx,
  }: IPaymentReceivedEditedPayload) {
    await this.write(
      trx,
      'edited',
      AbilitySubject.PaymentReceive,
      paymentReceive.id,
      {
        paymentReceiveNo: paymentReceive.paymentReceiveNo,
        amount: paymentReceive.amount,
      },
    );
  }

  @OnEvent(events.paymentReceive.onDeleted)
  async onPaymentReceivedDeleted({
    paymentReceiveId,
    oldPaymentReceive,
    trx,
  }: IPaymentReceivedDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.PaymentReceive,
      paymentReceiveId,
      { paymentReceiveNo: oldPaymentReceive.paymentReceiveNo },
    );
  }

  // --- Bill payments (payments made) ---
  @OnEvent(events.billPayment.onCreated)
  async onBillPaymentCreated({
    billPayment,
    trx,
  }: IBillPaymentEventCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.PaymentMade,
      billPayment.id,
      {
        paymentNumber: billPayment.paymentNumber,
        amount: billPayment.amount,
        currencyCode: billPayment.currencyCode,
      },
    );
  }

  @OnEvent(events.billPayment.onEdited)
  async onBillPaymentEdited({
    billPayment,
    trx,
  }: IBillPaymentEventEditedPayload) {
    await this.write(
      trx,
      'edited',
      AbilitySubject.PaymentMade,
      billPayment.id,
      {
        paymentNumber: billPayment.paymentNumber,
        amount: billPayment.amount,
      },
    );
  }

  @OnEvent(events.billPayment.onDeleted)
  async onBillPaymentDeleted({
    billPaymentId,
    oldBillPayment,
    trx,
  }: IBillPaymentEventDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.PaymentMade,
      billPaymentId,
      { paymentNumber: oldBillPayment.paymentNumber },
    );
  }

  // --- Expenses ---
  @OnEvent(events.expenses.onCreated)
  async onExpenseCreated({ expense, expenseId, trx }: IExpenseCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Expense, expenseId, {
      amount: expense.totalAmount,
      currencyCode: expense.currencyCode,
    });
  }

  @OnEvent(events.expenses.onEdited)
  async onExpenseEdited({ expense, expenseId, trx }: IExpenseEventEditPayload) {
    await this.write(trx, 'edited', AbilitySubject.Expense, expenseId, {
      amount: expense.totalAmount,
      currencyCode: expense.currencyCode,
    });
  }

  @OnEvent(events.expenses.onDeleted)
  async onExpenseDeleted({
    expenseId,
    oldExpense,
    trx,
  }: IExpenseEventDeletePayload) {
    await this.write(trx, 'deleted', AbilitySubject.Expense, expenseId, {
      amount: oldExpense.totalAmount,
    });
  }

  @OnEvent(events.expenses.onPublished)
  async onExpensePublished({
    expense,
    expenseId,
    trx,
  }: IExpenseEventPublishedPayload) {
    await this.write(trx, 'published', AbilitySubject.Expense, expenseId, {
      amount: expense.totalAmount,
      currencyCode: expense.currencyCode,
    });
  }

  // --- Credit notes ---
  @OnEvent(events.creditNote.onCreated)
  async onCreditNoteCreated({ creditNote, trx }: ICreditNoteCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.CreditNote, creditNote.id, {
      creditNoteNumber: creditNote.creditNoteNumber,
      amount: creditNote.total,
      currencyCode: creditNote.currencyCode,
    });
  }

  @OnEvent(events.creditNote.onEdited)
  async onCreditNoteEdited({ creditNote, trx }: ICreditNoteEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.CreditNote, creditNote.id, {
      creditNoteNumber: creditNote.creditNoteNumber,
      amount: creditNote.total,
    });
  }

  @OnEvent(events.creditNote.onDeleted)
  async onCreditNoteDeleted({
    creditNoteId,
    oldCreditNote,
    trx,
  }: ICreditNoteDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.CreditNote, creditNoteId, {
      creditNoteNumber: oldCreditNote.creditNoteNumber,
    });
  }

  @OnEvent(events.creditNote.onOpened)
  async onCreditNoteOpened({ creditNote, trx }: ICreditNoteOpenedPayload) {
    await this.write(trx, 'opened', AbilitySubject.CreditNote, creditNote.id, {
      creditNoteNumber: creditNote.creditNoteNumber,
    });
  }

  @OnEvent(events.creditNote.onRefundCreated)
  async onCreditNoteRefundCreated({
    trx,
    refundCreditNote,
    creditNote,
  }: IRefundCreditNoteCreatedPayload) {
    await this.write(
      trx,
      'refund_created',
      'CreditNoteRefund',
      refundCreditNote.id,
      {
        creditNoteId: creditNote.id,
        amount: refundCreditNote.amount,
      },
    );
  }

  // --- Vendor credits ---
  @OnEvent(events.vendorCredit.onCreated)
  async onVendorCreditCreated({
    vendorCredit,
    trx,
  }: IVendorCreditCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.VendorCredit,
      vendorCredit.id,
      {
        vendorCreditNumber: vendorCredit.vendorCreditNumber,
        total: vendorCredit.total,
        currencyCode: vendorCredit.currencyCode,
      },
    );
  }

  @OnEvent(events.vendorCredit.onEdited)
  async onVendorCreditEdited({
    vendorCredit,
    trx,
  }: IVendorCreditEditedPayload) {
    await this.write(
      trx,
      'edited',
      AbilitySubject.VendorCredit,
      vendorCredit.id,
      {
        vendorCreditNumber: vendorCredit.vendorCreditNumber,
        total: vendorCredit.total,
      },
    );
  }

  @OnEvent(events.vendorCredit.onDeleted)
  async onVendorCreditDeleted({
    vendorCreditId,
    oldVendorCredit,
    trx,
  }: IVendorCreditDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.VendorCredit,
      vendorCreditId,
      { vendorCreditNumber: oldVendorCredit.vendorCreditNumber },
    );
  }

  @OnEvent(events.vendorCredit.onOpened)
  async onVendorCreditOpened({
    vendorCredit,
    vendorCreditId,
    trx,
  }: IVendorCreditOpenedPayload) {
    await this.write(
      trx,
      'opened',
      AbilitySubject.VendorCredit,
      vendorCreditId,
      {
        vendorCreditNumber: vendorCredit.vendorCreditNumber,
      },
    );
  }

  @OnEvent(events.vendorCredit.onRefundCreated)
  async onVendorCreditRefundCreated({
    trx,
    refundVendorCredit,
    vendorCredit,
  }: IRefundVendorCreditCreatedPayload) {
    await this.write(
      trx,
      'refund_created',
      'VendorCreditRefund',
      refundVendorCredit.id,
      { vendorCreditId: vendorCredit.id, amount: refundVendorCredit.amount },
    );
  }

  // --- Manual journals ---
  @OnEvent(events.manualJournals.onCreated)
  async onManualJournalCreated({
    manualJournal,
    trx,
  }: IManualJournalEventCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.ManualJournal,
      manualJournal.id,
      {
        journalNumber: manualJournal.journalNumber,
        amount: manualJournal.amount,
        currencyCode: manualJournal.currencyCode,
      },
    );
  }

  @OnEvent(events.manualJournals.onEdited)
  async onManualJournalEdited({
    manualJournal,
    trx,
  }: IManualJournalEventEditedPayload) {
    await this.write(
      trx,
      'edited',
      AbilitySubject.ManualJournal,
      manualJournal.id,
      {
        journalNumber: manualJournal.journalNumber,
        amount: manualJournal.amount,
      },
    );
  }

  @OnEvent(events.manualJournals.onDeleted)
  async onManualJournalDeleted({
    manualJournalId,
    trx,
  }: IManualJournalEventDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.ManualJournal,
      manualJournalId,
      {},
    );
  }

  @OnEvent(events.manualJournals.onPublished)
  async onManualJournalPublished({
    manualJournal,
    trx,
  }: IManualJournalEventPublishedPayload) {
    await this.write(
      trx,
      'published',
      AbilitySubject.ManualJournal,
      manualJournal.id,
      { journalNumber: manualJournal.journalNumber },
    );
  }

  // --- Cashflow ---
  /** Retain the decision and original bank values even after the generated posting is replaced. */
  @OnEvent(events.cashflow.onBankUpdateResolved, { suppressErrors: false })
  async onBankUpdateResolved({
    trx,
    postingId,
    replacementId,
    action,
    rows,
  }: BankUpdateResolved) {
    await this.write(
      trx,
      action === 'keep' ? 'bank_update_kept' : 'bank_update_applied',
      AbilitySubject.Cashflow,
      postingId,
      { replacementId, rows },
    );
  }

  @OnEvent(events.cashflow.onTransactionCreated)
  async onCashflowCreated({
    cashflowTransaction,
    trx,
  }: ICommandCashflowCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.Cashflow,
      cashflowTransaction.id,
      {
        amount: cashflowTransaction.amount,
        currencyCode: cashflowTransaction.currencyCode,
      },
    );
  }

  @OnEvent(events.cashflow.onTransactionDeleted)
  async onCashflowDeleted({
    cashflowTransactionId,
    trx,
  }: ICommandCashflowDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.Cashflow,
      cashflowTransactionId,
      {},
    );
  }

  @OnEvent(events.cashflow.onTransactionCategorized)
  async onCashflowCategorized({
    cashflowTransaction,
    trx,
  }: ICashflowTransactionCategorizedPayload) {
    await this.write(
      trx,
      'categorized',
      AbilitySubject.Cashflow,
      cashflowTransaction.id,
      { amount: cashflowTransaction.amount },
    );
  }

  // --- GL accounts ---
  @OnEvent(events.accounts.onCreated)
  async onAccountCreated({
    account,
    accountId,
    trx,
  }: IAccountEventCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Account, accountId, {
      name: account.name,
      code: account.code,
    });
  }

  @OnEvent(events.accounts.onDeleted)
  async onAccountDeleted({
    accountId,
    oldAccount,
    trx,
  }: IAccountEventDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Account, accountId, {
      name: oldAccount.name,
      code: oldAccount.code,
    });
  }

  @OnEvent(events.accounts.onActivated)
  async onAccountActivated({
    accountId,
    activate,
    account,
    trx,
  }: IAccountEventActivatedPayload) {
    await this.write(
      trx,
      activate ? 'activated' : 'inactivated',
      AbilitySubject.Account,
      accountId,
      {
        name: account.name,
        code: account.code,
      },
    );
  }

  // --- Contacts (Customers/Vendors) ---
  @OnEvent(events.contacts.onActivated)
  async onContactActivated({
    contactId,
    contact,
  }: {
    contactId: number;
    contact: any;
  }) {
    const subject =
      contact.contactService === 'vendor'
        ? AbilitySubject.Vendor
        : AbilitySubject.Customer;
    await this.write(null, 'activated', subject, contactId, {
      displayName: contact.displayName,
      email: contact.email,
    });
  }

  @OnEvent(events.contacts.onInactivated)
  async onContactInactivated({
    contactId,
    contact,
  }: {
    contactId: number;
    contact: any;
  }) {
    const subject =
      contact.contactService === 'vendor'
        ? AbilitySubject.Vendor
        : AbilitySubject.Customer;
    await this.write(null, 'inactivated', subject, contactId, {
      displayName: contact.displayName,
      email: contact.email,
    });
  }

  // --- Inventory adjustments ---
  @OnEvent(events.inventoryAdjustment.onQuickCreated)
  async onInventoryAdjustmentCreated({
    inventoryAdjustment,
    inventoryAdjustmentId,
    trx,
  }: IInventoryAdjustmentEventCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.InventoryAdjustment,
      inventoryAdjustmentId,
      { reason: inventoryAdjustment.reason },
    );
  }

  @OnEvent(events.inventoryAdjustment.onPublished)
  async onInventoryAdjustmentPublished({
    inventoryAdjustment,
    inventoryAdjustmentId,
    trx,
  }: IInventoryAdjustmentEventPublishedPayload) {
    await this.write(
      trx,
      'published',
      AbilitySubject.InventoryAdjustment,
      inventoryAdjustmentId,
      { reason: inventoryAdjustment.reason },
    );
  }

  @OnEvent(events.inventoryAdjustment.onDeleted)
  async onInventoryAdjustmentDeleted({
    inventoryAdjustmentId,
    trx,
  }: IInventoryAdjustmentEventDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.InventoryAdjustment,
      inventoryAdjustmentId,
      {},
    );
  }

  // --- Warehouse transfers ---
  @OnEvent(events.warehouseTransfer.onCreated)
  async onWarehouseTransferCreated({
    warehouseTransfer,
    trx,
  }: IWarehouseTransferCreated) {
    await this.write(
      trx,
      'created',
      'WarehouseTransfer',
      warehouseTransfer.id,
      {
        transactionNumber: (warehouseTransfer as { transactionNumber?: string })
          .transactionNumber,
      },
    );
  }

  @OnEvent(events.warehouseTransfer.onEdited)
  async onWarehouseTransferEdited({
    warehouseTransfer,
    trx,
  }: IWarehouseTransferEditedPayload) {
    await this.write(trx, 'edited', 'WarehouseTransfer', warehouseTransfer.id, {
      transactionNumber: (warehouseTransfer as { transactionNumber?: string })
        .transactionNumber,
    });
  }

  @OnEvent(events.warehouseTransfer.onDeleted)
  async onWarehouseTransferDeleted({
    oldWarehouseTransfer,
    trx,
  }: IWarehouseTransferDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      'WarehouseTransfer',
      oldWarehouseTransfer.id,
      {},
    );
  }

  @OnEvent(events.warehouseTransfer.onInitiated)
  async onWarehouseTransferInitiated({
    warehouseTransfer,
    trx,
  }: IWarehouseTransferInitiatedPayload) {
    await this.write(
      trx,
      'initiated',
      'WarehouseTransfer',
      warehouseTransfer.id,
      {
        transactionNumber: (warehouseTransfer as { transactionNumber?: string })
          .transactionNumber,
      },
    );
  }

  @OnEvent(events.warehouseTransfer.onTransferred)
  async onWarehouseTransferTransferred({
    warehouseTransfer,
    trx,
  }: IWarehouseTransferTransferredPayload) {
    await this.write(
      trx,
      'transferred',
      'WarehouseTransfer',
      warehouseTransfer.id,
      {
        transactionNumber: (warehouseTransfer as { transactionNumber?: string })
          .transactionNumber,
      },
    );
  }

  // --- Transactions locking (settings change; no trx on payload) ---
  /**
   * Record each saved change to a transaction lock or its temporary unlock window.
   */
  @OnEvent(events.transactionsLocking.locked)
  @OnEvent(events.transactionsLocking.lockCanceled)
  @OnEvent(events.transactionsLocking.partialUnlocked)
  @OnEvent(events.transactionsLocking.partialUnlockCanceled)
  async onTransactionsLockingChanged(payload: TransactionsLockingChange) {
    await this.write(
      undefined,
      'locking_changed',
      'TransactionsLocking',
      null,
      transactionsLockingMetadata(payload),
    );
  }

  // --- Sale estimates ---
  @OnEvent(events.saleEstimate.onCreated)
  async onSaleEstimateCreated({
    saleEstimate,
    saleEstimateId,
    trx,
  }: ISaleEstimateCreatedPayload) {
    await this.write(
      trx,
      'created',
      AbilitySubject.SaleEstimate,
      saleEstimate?.id ?? saleEstimateId,
      {
        estimateNumber: saleEstimate.estimateNumber,
        total: saleEstimate.total,
        currencyCode: saleEstimate.currencyCode,
      },
    );
  }

  @OnEvent(events.saleEstimate.onEdited)
  async onSaleEstimateEdited({
    saleEstimate,
    estimateId,
    trx,
  }: ISaleEstimateEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.SaleEstimate, estimateId, {
      estimateNumber: saleEstimate.estimateNumber,
      total: saleEstimate.total,
    });
  }

  @OnEvent(events.saleEstimate.onDeleted)
  async onSaleEstimateDeleted({
    saleEstimateId,
    oldSaleEstimate,
    trx,
  }: ISaleEstimateDeletedPayload) {
    await this.write(
      trx,
      'deleted',
      AbilitySubject.SaleEstimate,
      saleEstimateId,
      { estimateNumber: oldSaleEstimate.estimateNumber },
    );
  }

  // --- Items ---
  @OnEvent(events.item.onCreated)
  async onItemCreated({ item, itemId, trx }: IItemEventCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Item, itemId, {
      name: item.name,
      code: item.code,
      type: item.type,
    });
  }

  @OnEvent(events.item.onEdited)
  async onItemEdited({ item, itemId, trx }: IItemEventEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.Item, itemId, {
      name: item.name,
      code: item.code,
      type: item.type,
    });
  }

  @OnEvent(events.item.onDeleted)
  async onItemDeleted({ itemId, oldItem, trx }: IItemEventDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Item, itemId, {
      name: oldItem.name,
      code: oldItem.code,
      type: oldItem.type,
    });
  }

  @OnEvent(events.item.onActivated)
  async onItemActivated({ item, itemId, trx }: IItemEventActivatedPayload) {
    await this.write(trx, 'activated', AbilitySubject.Item, itemId, {
      name: item.name,
      code: item.code,
      type: item.type,
    });
  }

  @OnEvent(events.item.onInactivated)
  async onItemInactivated({ item, itemId, trx }: IItemEventInactivatedPayload) {
    await this.write(trx, 'inactivated', AbilitySubject.Item, itemId, {
      name: item.name,
      code: item.code,
      type: item.type,
    });
  }

  // --- Customers ---
  @OnEvent(events.customers.onCreated)
  async onCustomerCreated({
    customer,
    customerId,
    trx,
  }: ICustomerEventCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Customer, customerId, {
      displayName: customer.displayName,
      email: customer.email,
    });
  }

  @OnEvent(events.customers.onEdited)
  async onCustomerEdited({
    customer,
    customerId,
    trx,
  }: ICustomerEventEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.Customer, customerId, {
      displayName: customer.displayName,
      email: customer.email,
    });
  }

  @OnEvent(events.customers.onDeleted)
  async onCustomerDeleted({
    customerId,
    oldCustomer,
    trx,
  }: ICustomerEventDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Customer, customerId, {
      displayName: oldCustomer.displayName,
      email: oldCustomer.email,
    });
  }

  // --- Vendors ---
  @OnEvent(events.vendors.onCreated)
  async onVendorCreated({ vendor, vendorId, trx }: IVendorEventCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Vendor, vendorId, {
      displayName: vendor.displayName,
      email: vendor.email,
    });
  }

  @OnEvent(events.vendors.onEdited)
  async onVendorEdited({ vendor, vendorId, trx }: IVendorEventEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.Vendor, vendorId, {
      displayName: vendor.displayName,
      email: vendor.email,
    });
  }

  @OnEvent(events.vendors.onDeleted)
  async onVendorDeleted({
    vendorId,
    oldVendor,
    trx,
  }: IVendorEventDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Vendor, vendorId, {
      displayName: oldVendor.displayName,
      email: oldVendor.email,
    });
  }

  // --- Roles ---
  @OnEvent(events.roles.onCreated)
  async onRoleCreated({ role, trx }: IRoleCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Role, role.id, {
      roleName: role.name,
    });
  }

  @OnEvent(events.roles.onEdited)
  async onRoleEdited({ role, oldRole, trx }: IRoleEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.Role, role.id, {
      roleName: role.name,
      oldRoleName: oldRole.name,
    });
  }

  @OnEvent(events.roles.onDeleted)
  async onRoleDeleted({ roleId, oldRole, trx }: IRoleDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Role, roleId, {
      roleName: oldRole.name,
    });
  }

  // --- Tax Rates ---
  @OnEvent(events.taxRates.onCreated)
  async onTaxRateCreated({ taxRate, trx }: ITaxRateCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.TaxRate, taxRate.id, {
      name: taxRate.name,
      rate: taxRate.rate,
      code: taxRate.code,
    });
  }

  @OnEvent(events.taxRates.onEdited)
  async onTaxRateEdited({
    taxRate,
    oldTaxRate: _oldTaxRate,
    trx,
  }: ITaxRateEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.TaxRate, taxRate.id, {
      name: taxRate.name,
      rate: taxRate.rate,
      code: taxRate.code,
    });
  }

  @OnEvent(events.taxRates.onDeleted)
  async onTaxRateDeleted({ oldTaxRate, trx }: ITaxRateDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.TaxRate, oldTaxRate.id, {
      name: oldTaxRate.name,
      rate: oldTaxRate.rate,
      code: oldTaxRate.code,
    });
  }

  @OnEvent(events.taxRates.onActivated)
  async onTaxRateActivated({ taxRateId, trx }: ITaxRateActivatedPayload) {
    await this.write(trx, 'activated', AbilitySubject.TaxRate, taxRateId, {});
  }

  // --- Warehouse ---
  @OnEvent(events.warehouse.onCreated)
  async onWarehouseCreated({
    warehouse,
    warehouseDTO,
    trx,
  }: IWarehouseCreatedPayload) {
    await this.write(trx, 'created', AbilitySubject.Warehouse, warehouse.id, {
      code: warehouseDTO.code,
    });
  }

  @OnEvent(events.warehouse.onEdited)
  async onWarehouseEdited({
    warehouse,
    warehouseDTO,
    trx,
  }: IWarehouseEditedPayload) {
    await this.write(trx, 'edited', AbilitySubject.Warehouse, warehouse.id, {
      code: warehouseDTO.code,
    });
  }

  @OnEvent(events.warehouse.onDeleted)
  async onWarehouseDeleted({ warehouseId, trx }: IWarehouseDeletedPayload) {
    await this.write(trx, 'deleted', AbilitySubject.Warehouse, warehouseId, {});
  }

  // --- Branches ---
  @OnEvent(events.branch.onActivated)
  async onBranchActivated({ primaryBranch, trx }: IBranchesActivatedPayload) {
    await this.write(
      trx,
      'activated',
      AbilitySubject.Branch,
      primaryBranch.id,
      {
        name: primaryBranch.name,
        code: primaryBranch.code,
      },
    );
  }

  @OnEvent(events.branch.onMarkedPrimary)
  async onBranchMarkedPrimary({
    markedBranch,
    trx,
  }: IBranchMarkedAsPrimaryPayload) {
    await this.write(
      trx,
      'marked_primary',
      AbilitySubject.Branch,
      markedBranch.id,
      {
        name: markedBranch.name,
        code: markedBranch.code,
      },
    );
  }

  // --- Item Category ---
  @OnEvent(events.itemCategory.onCreated)
  async onItemCategoryCreated({
    itemCategory,
    trx,
  }: IItemCategoryCreatedPayload) {
    await this.write(trx, 'created', 'ItemCategory', itemCategory.id, {
      name: itemCategory.name,
      description: itemCategory.description,
    });
  }

  @OnEvent(events.itemCategory.onEdited)
  async onItemCategoryEdited({
    oldItemCategory,
    trx,
  }: IItemCategoryEditedPayload) {
    await this.write(trx, 'edited', 'ItemCategory', oldItemCategory.id, {
      name: oldItemCategory.name,
      description: oldItemCategory.description,
    });
  }

  @OnEvent(events.itemCategory.onDeleted)
  async onItemCategoryDeleted({
    itemCategoryId,
    oldItemCategory,
  }: IItemCategoryDeletedPayload) {
    await this.write(undefined, 'deleted', 'ItemCategory', itemCategoryId, {
      name: oldItemCategory.name,
    });
  }

  // --- Bank Rules ---
  @OnEvent(events.bankRules.onCreated)
  async onBankRuleCreated({ bankRule, trx }: IBankRuleEventCreatedPayload) {
    await this.write(trx, 'created', 'BankRule', bankRule.id, {
      name: bankRule.name,
      applyIfAccountId: bankRule.applyIfAccountId,
    });
  }

  @OnEvent(events.bankRules.onEdited)
  async onBankRuleEdited({
    bankRule,
    oldBankRule: _oldBankRule,
    trx,
  }: IBankRuleEventEditedPayload) {
    await this.write(trx, 'edited', 'BankRule', bankRule.id, {
      name: bankRule.name,
      applyIfAccountId: bankRule.applyIfAccountId,
    });
  }

  @OnEvent(events.bankRules.onDeleted)
  async onBankRuleDeleted({ ruleId, trx }: IBankRuleEventDeletedPayload) {
    await this.write(trx, 'deleted', 'BankRule', ruleId, {});
  }

  // --- Uncategorized Transactions (Imported) ---
  @OnEvent(events.cashflow.onTransactionUncategorizedCreated)
  async onUncategorizedTransactionCreated({
    uncategorizedTransaction,
    trx,
  }: IUncategorizedTransactionCreatedEventPayload) {
    await this.write(
      trx,
      'created',
      'UncategorizedTransaction',
      uncategorizedTransaction.id,
      {
        amount: uncategorizedTransaction.amount,
        currencyCode: uncategorizedTransaction.currencyCode,
        payee: uncategorizedTransaction.payee,
        description: uncategorizedTransaction.description,
        plaidTransactionId: uncategorizedTransaction.plaidTransactionId,
      },
    );
  }

  // --- Plaid Sync Events ---
  @OnEvent(events.plaid.onTransactionsSynced)
  async onPlaidTransactionsSynced({
    plaidAccountId,
    batch,
    trx,
  }: IPlaidTransactionsSyncedEventPayload) {
    await this.write(trx, 'synced', 'PlaidTransactions', null, {
      plaidAccountId,
      batch,
    });
  }

  // --- Plaid webhook received ---
  @OnEvent(events.plaid.onWebhookReceived)
  async onPlaidWebhookReceived({
    plaidItemId,
    webhookType,
    webhookCode,
  }: IPlaidWebhookReceivedEventPayload) {
    await this.write(undefined, 'webhook_received', 'PlaidWebhook', null, {
      plaidItemId,
      webhookType,
      webhookCode,
    });
  }

  // --- Excluded Bank Transactions ---
  @OnEvent(events.bankTransactions.onExcluded)
  async onBankTransactionExcluded({
    uncategorizedTransactionId,
    uncategorizedTransaction,
    trx,
  }: IBankTransactionExcludedEventPayload) {
    await this.write(
      trx,
      'excluded',
      'BankTransaction',
      uncategorizedTransactionId,
      {
        amount: uncategorizedTransaction?.amount,
        currencyCode: uncategorizedTransaction?.currencyCode,
        payee: uncategorizedTransaction?.payee,
        description: uncategorizedTransaction?.description,
        accountId: uncategorizedTransaction?.accountId,
      },
    );
  }

  @OnEvent(events.bankTransactions.onUnexcluded)
  async onBankTransactionUnexcluded({
    uncategorizedTransactionId,
    uncategorizedTransaction,
    trx,
  }: IBankTransactionUnexcludedEventPayload) {
    await this.write(
      trx,
      'unexcluded',
      'BankTransaction',
      uncategorizedTransactionId,
      {
        amount: uncategorizedTransaction?.amount,
        currencyCode: uncategorizedTransaction?.currencyCode,
        payee: uncategorizedTransaction?.payee,
        description: uncategorizedTransaction?.description,
        accountId: uncategorizedTransaction?.accountId,
      },
    );
  }

  // --- Plaid item linked ---
  @OnEvent(events.plaid.onItemCreated)
  async onPlaidItemCreated({
    plaidItemId,
    plaidInstitutionId,
  }: IPlaidItemCreatedEventPayload) {
    await this.write(undefined, 'linked', 'PlaidItem', null, {
      plaidItemId,
      plaidInstitutionId,
    });
  }

  // --- Bank account disconnected ---
  @OnEvent(events.bankAccount.onDisconnected)
  async onBankAccountDisconnected({
    bankAccountId,
    trx,
  }: IBankAccountDisconnectedEventPayload) {
    await this.write(trx, 'disconnected', 'BankAccount', bankAccountId, {
      bankAccountId,
    });
  }

  // --- Bank transaction matched ---
  @OnEvent(events.bankMatch.onMatched)
  async onBankTransactionMatched({
    uncategorizedTransactionIds,
    matchedTransactions,
    trx,
  }: IBankTransactionMatchedEventPayload) {
    await this.write(trx, 'matched', 'BankTransaction', null, {
      uncategorizedTransactionIds,
      matchedTransactions,
      count: uncategorizedTransactionIds?.length,
    });
  }

  // --- Bank transaction unmatched ---
  @OnEvent(events.bankMatch.onUnmatched)
  async onBankTransactionUnmatched({
    uncategorizedTransactionId,
    trx,
  }: IBankTransactionUnmatchedEventPayload) {
    await this.write(
      trx,
      'unmatched',
      'BankTransaction',
      uncategorizedTransactionId,
      { uncategorizedTransactionId },
    );
  }

  // --- Pending bank transaction removed ---
  @OnEvent(events.bankTransactions.onPendingRemoved)
  async onPendingTransactionRemoved({
    uncategorizedTransactionId,
    pendingTransaction,
    trx,
  }: IPendingTransactionRemovedEventPayload) {
    await this.write(
      trx,
      'removed',
      'UncategorizedTransaction',
      uncategorizedTransactionId,
      {
        amount: pendingTransaction?.amount,
        currencyCode: pendingTransaction?.currencyCode,
        payee: pendingTransaction?.payee,
        description: pendingTransaction?.description,
        accountId: pendingTransaction?.accountId,
      },
    );
  }

  // --- Bank transactions recognized ---
  @OnEvent(events.bankRecognize.onRecognized)
  async onBankTransactionsRecognized({
    ruleId,
    uncategorizedTransactionIds,
    recognizedCount,
    trx,
  }: IBankTransactionRecognizedEventPayload) {
    await this.write(trx, 'recognized', 'RecognizedTransaction', null, {
      ruleId,
      count: recognizedCount,
      uncategorizedTransactionIds,
    });
  }

  // --- Bank transactions reverted ---
  @OnEvent(events.bankRecognize.onReverted)
  async onBankTransactionsReverted({
    ruleId,
    uncategorizedTransactionIds,
    trx,
  }: IBankTransactionRevertedEventPayload) {
    await this.write(trx, 'reverted', 'RecognizedTransaction', null, {
      ruleId,
      uncategorizedTransactionIds,
    });
  }
}
