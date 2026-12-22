import { ItemAction } from '@/interfaces/Item';
import { ReportsAction } from '../FinancialStatements/types/Report.types';
import { InventoryAdjustmentAction } from '../InventoryAdjutments/types/InventoryAdjustments.types';
import { CashflowAction } from '../BankingTransactions/types/BankingTransactions.types';
import { ManualJournalAction } from '../ManualJournals/types/ManualJournals.types';
import { AccountAction } from '@/interfaces/Account';
import { VendorCreditAction } from '../VendorCredit/types/VendorCredit.types';
import { IPaymentMadeAction } from '../BillPayments/types/BillPayments.types';
import { ExpenseAction } from '../Expenses/Expenses.types';
import {
  CustomerAction,
  VendorAction,
} from '../Customers/types/Customers.types';
import { SaleEstimateAction } from '../SaleEstimates/types/SaleEstimates.types';
import { SaleInvoiceAction } from '../SaleInvoices/SaleInvoice.types';
import { RecurringInvoiceAction } from '../RecurringInvoices/RecurringInvoice.types';
import { CreditNoteAction } from '../CreditNotes/types/CreditNotes.types';
import { SaleReceiptAction } from '../SaleReceipts/types/SaleReceipts.types';
import { BillAction } from '../Bills/Bills.types';
import {
  AbilitySubject,
  ISubjectAbilitiesSchema,
  ISubjectAbilitySchema,
  RecurringJournalAction,
  RoleAction,
} from './Roles.types';
import { PaymentReceiveAction } from '../PaymentReceived/types/PaymentReceived.types';
import { PreferencesAction } from '../Settings/Settings.types';
import { AuditLogAction } from '../EE/AuditLogs/types/AuditLogs.types';
import { AttachmentAction } from '../Attachments/Attachments.types';
import { WarehouseTransferAction } from '../Warehouses/Warehouse.types';
import { BudgetAction } from '../EE/Budgets/types/Budgets.types';
import { Features } from '@/common/types/Features';

export const AbilitySchema: ISubjectAbilitiesSchema[] = [
  {
    subject: AbilitySubject.Account,
    subjectLabel: 'ability.accounts',
    abilities: [
      { key: AccountAction.VIEW, label: 'ability.view' },
      { key: AccountAction.CREATE, label: 'ability.create' },
      { key: AccountAction.EDIT, label: 'ability.edit' },
      { key: AccountAction.DELETE, label: 'ability.delete' },
    ],
    extraAbilities: [
      {
        key: AccountAction.TransactionsLocking,
        label: 'ability.transactions_locking',
      },
    ],
  },
  {
    subject: AbilitySubject.ManualJournal,
    subjectLabel: 'ability.manual_journal',
    abilities: [
      { key: ManualJournalAction.View, label: 'ability.view' },
      { key: ManualJournalAction.Create, label: 'ability.create' },
      { key: ManualJournalAction.Edit, label: 'ability.edit' },
      { key: ManualJournalAction.Delete, label: 'ability.delete' },
    ],
  },
  {
    subject: AbilitySubject.Budget,
    subjectLabel: 'ability.budgets',
    feature: Features.BUDGETING,
    abilities: [
      { key: BudgetAction.View, label: 'ability.view', default: true },
      { key: BudgetAction.Create, label: 'ability.create', default: true },
      { key: BudgetAction.Edit, label: 'ability.edit', default: true },
      { key: BudgetAction.Delete, label: 'ability.delete' },
    ],
  },
  {
    subject: AbilitySubject.Cashflow,
    subjectLabel: 'ability.cashflow',
    abilities: [
      { key: CashflowAction.View, label: 'ability.view' },
      { key: CashflowAction.Create, label: 'ability.create' },
      { key: CashflowAction.Delete, label: 'ability.delete' },
    ],
    extraAbilities: [
      { key: CashflowAction.Reconcile, label: 'ability.reconcile' },
      {
        key: CashflowAction.UndoReconciliation,
        label: 'ability.undo_reconciliation',
      },
    ],
  },
  {
    subject: AbilitySubject.Item,
    subjectLabel: 'ability.items',
    abilities: [
      { key: ItemAction.VIEW, label: 'ability.view', default: true },
      { key: ItemAction.CREATE, label: 'ability.create', default: true },
      { key: ItemAction.EDIT, label: 'ability.edit', default: true },
      { key: ItemAction.DELETE, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.InventoryAdjustment,
    subjectLabel: 'ability.inventory_adjustment',
    abilities: [
      {
        key: InventoryAdjustmentAction.VIEW,
        label: 'ability.view',
        default: true,
      },
      {
        key: InventoryAdjustmentAction.CREATE,
        label: 'ability.create',
        default: true,
      },
      {
        key: InventoryAdjustmentAction.EDIT,
        label: 'ability.edit',
        default: true,
      },
      { key: InventoryAdjustmentAction.DELETE, label: 'ability.delete' },
    ],
  },
  {
    subject: AbilitySubject.Customer,
    subjectLabel: 'ability.customers',
    // description: 'Description is here',
    abilities: [
      { key: CustomerAction.View, label: 'ability.view', default: true },
      { key: CustomerAction.Create, label: 'ability.create', default: true },
      { key: CustomerAction.Edit, label: 'ability.edit', default: true },
      { key: CustomerAction.Delete, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.Vendor,
    subjectLabel: 'ability.vendors',
    abilities: [
      { key: VendorAction.View, label: 'ability.view', default: true },
      { key: VendorAction.Create, label: 'ability.create', default: true },
      { key: VendorAction.Edit, label: 'ability.edit', default: true },
      { key: VendorAction.Delete, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.SaleEstimate,
    subjectLabel: 'ability.sale_estimates',
    abilities: [
      { key: SaleEstimateAction.View, label: 'ability.view', default: true },
      {
        key: SaleEstimateAction.Create,
        label: 'ability.create',
        default: true,
      },
      { key: SaleEstimateAction.Edit, label: 'ability.edit', default: true },
      {
        key: SaleEstimateAction.Delete,
        label: 'ability.delete',
        default: true,
      },
    ],
  },
  {
    subject: AbilitySubject.SaleInvoice,
    subjectLabel: 'ability.sale_invoices',
    abilities: [
      { key: SaleInvoiceAction.View, label: 'ability.view', default: true },
      { key: SaleInvoiceAction.Create, label: 'ability.create', default: true },
      { key: SaleInvoiceAction.Edit, label: 'ability.edit', default: true },
      { key: SaleInvoiceAction.Delete, label: 'ability.delete', default: true },
    ],
    extraAbilities: [
      { key: SaleInvoiceAction.Writeoff, label: 'Due amount to bad debit' },
    ],
  },
  {
    subject: AbilitySubject.RecurringInvoice,
    subjectLabel: 'ability.recurring_invoices',
    abilities: [
      {
        key: RecurringInvoiceAction.View,
        label: 'ability.view',
        default: true,
      },
      {
        key: RecurringInvoiceAction.Create,
        label: 'ability.create',
        default: true,
      },
      {
        key: RecurringInvoiceAction.Edit,
        label: 'ability.edit',
        default: true,
      },
      {
        key: RecurringInvoiceAction.Delete,
        label: 'ability.delete',
        default: true,
      },
    ],
  },
  {
    subject: AbilitySubject.RecurringJournal,
    subjectLabel: 'ability.recurring_journals',
    abilities: [
      {
        key: RecurringJournalAction.View,
        label: 'ability.view',
        default: true,
      },
      {
        key: RecurringJournalAction.Create,
        label: 'ability.create',
        default: true,
      },
      {
        key: RecurringJournalAction.Edit,
        label: 'ability.edit',
        default: true,
      },
      {
        key: RecurringJournalAction.Delete,
        label: 'ability.delete',
        default: true,
      },
    ],
  },
  {
    subject: AbilitySubject.SaleReceipt,
    subjectLabel: 'ability.sale_receipts',
    abilities: [
      { key: SaleReceiptAction.View, label: 'ability.view', default: true },
      { key: SaleReceiptAction.Create, label: 'ability.create', default: true },
      { key: SaleReceiptAction.Edit, label: 'ability.edit', default: true },
      { key: SaleReceiptAction.Delete, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.CreditNote,
    subjectLabel: 'ability.credit_note',
    abilities: [
      { key: CreditNoteAction.View, label: 'ability.view', default: true },
      { key: CreditNoteAction.Create, label: 'ability.create', default: true },
      { key: CreditNoteAction.Edit, label: 'ability.edit', default: true },
      { key: CreditNoteAction.Delete, label: 'ability.delete', default: true },
      { key: CreditNoteAction.Refund, label: 'ability.refund', default: true },
    ],
  },
  {
    subject: AbilitySubject.PaymentReceive,
    subjectLabel: 'ability.payments_receive',
    abilities: [
      { key: PaymentReceiveAction.View, label: 'ability.view', default: true },
      {
        key: PaymentReceiveAction.Create,
        label: 'ability.create',
        default: true,
      },
      { key: PaymentReceiveAction.Edit, label: 'ability.edit', default: true },
      {
        key: PaymentReceiveAction.Delete,
        label: 'ability.delete',
        default: true,
      },
    ],
  },
  {
    subject: AbilitySubject.Bill,
    subjectLabel: 'ability.purchase_invoices',
    abilities: [
      { key: BillAction.View, label: 'ability.view', default: true },
      { key: BillAction.Create, label: 'ability.create', default: true },
      { key: BillAction.Edit, label: 'ability.edit', default: true },
      { key: BillAction.Delete, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.VendorCredit,
    subjectLabel: 'ability.vendor_credit',
    abilities: [
      { key: VendorCreditAction.View, label: 'ability.view', default: true },
      {
        key: VendorCreditAction.Create,
        label: 'ability.create',
        default: true,
      },
      { key: VendorCreditAction.Edit, label: 'ability.edit', default: true },
      {
        key: VendorCreditAction.Delete,
        label: 'ability.delete',
        default: true,
      },
      {
        key: VendorCreditAction.Refund,
        label: 'ability.refund',
        default: true,
      },
    ],
  },
  {
    subject: AbilitySubject.PaymentMade,
    subjectLabel: 'ability.payments_made',
    abilities: [
      { key: IPaymentMadeAction.View, label: 'ability.view', default: true },
      {
        key: IPaymentMadeAction.Create,
        label: 'ability.create',
        default: true,
      },
      { key: IPaymentMadeAction.Edit, label: 'ability.edit', default: true },
      {
        key: IPaymentMadeAction.Delete,
        label: 'ability.delete',
        default: true,
      },
    ],
  },
  {
    subject: AbilitySubject.Expense,
    subjectLabel: 'ability.expenses',
    abilities: [
      { key: ExpenseAction.View, label: 'ability.view', default: true },
      { key: ExpenseAction.Create, label: 'ability.create', default: true },
      { key: ExpenseAction.Edit, label: 'ability.edit', default: true },
      { key: ExpenseAction.Delete, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.Report,
    subjectLabel: 'ability.all_reports',
    extraAbilities: [
      {
        key: ReportsAction.READ_BALANCE_SHEET,
        label: 'ability.balance_sheet_report',
      },
      {
        key: ReportsAction.READ_TRIAL_BALANCE_SHEET,
        label: 'ability.trial_balance_sheet_report',
      },
      {
        key: ReportsAction.READ_PROFIT_LOSS,
        label: 'ability.profit_loss_sheet',
      },
      { key: ReportsAction.READ_JOURNAL, label: 'ability.journal' },
      {
        key: ReportsAction.READ_GENERAL_LEDGET,
        label: 'ability.general_ledger',
      },
      {
        key: ReportsAction.READ_RECONCILIATION_STATUS,
        label: 'ability.reconciliation_status',
      },
      { key: ReportsAction.READ_CASHFLOW, label: 'ability.cashflow_report' },
      {
        key: ReportsAction.READ_AR_AGING_SUMMARY,
        label: 'ability.AR_aging_summary_report',
      },
      {
        key: ReportsAction.READ_AP_AGING_SUMMARY,
        label: 'ability.AP_aging_summary_report',
      },
      {
        key: ReportsAction.READ_PURCHASES_BY_ITEMS,
        label: 'ability.purchases_by_items',
      },
      {
        key: ReportsAction.READ_EXPENSE_DETAILS,
        label: 'ability.expense_details',
      },
      {
        key: ReportsAction.READ_SALES_BY_ITEMS,
        label: 'ability.sales_by_items_report',
      },
      {
        key: ReportsAction.READ_CUSTOMERS_TRANSACTIONS,
        label: 'ability.customers_transactions_report',
      },
      {
        key: ReportsAction.READ_VENDORS_TRANSACTIONS,
        label: 'ability.vendors_transactions_report',
      },
      {
        key: ReportsAction.READ_CUSTOMERS_SUMMARY_BALANCE,
        label: 'ability.customers_summary_balance_report',
      },
      {
        key: ReportsAction.READ_VENDORS_SUMMARY_BALANCE,
        label: 'ability.vendors_summary_balance_report',
      },
      {
        key: ReportsAction.READ_INVENTORY_VALUATION_SUMMARY,
        label: 'ability.inventory_valuation_summary',
      },
      {
        key: ReportsAction.READ_INVENTORY_SUMMARY,
        label: 'ability.inventory_summary',
      },
      {
        key: ReportsAction.READ_INVENTORY_ITEM_DETAILS,
        label: 'ability.inventory_items_details',
      },
      {
        key: ReportsAction.READ_BATCH_DETAILS,
        label: 'ability.batch_details',
      },
      {
        key: ReportsAction.READ_CASHFLOW_ACCOUNT_TRANSACTION,
        label: 'ability.cashflow_account_transactions',
      },
      {
        key: ReportsAction.READ_SALES_TAX_LIABILITY_SUMMARY,
        label: 'ability.sales_tax_liability_summary_report',
      },
      {
        key: ReportsAction.READ_BUDGET_VS_ACTUAL,
        label: 'ability.budget_vs_actual_report',
        feature: Features.BUDGETING,
      },
    ],
  },
  {
    subject: AbilitySubject.Preferences,
    subjectLabel: 'ability.preferences',
    extraAbilities: [
      {
        key: PreferencesAction.Mutate,
        label: 'ability.mutate_system_preferences',
      },
    ],
  },
  {
    subject: AbilitySubject.AuditLog,
    feature: Features.AUDIT_LOGS,
    subjectLabel: 'ability.audit_log',
    abilities: [{ key: AuditLogAction.View, label: 'ability.view' }],
  },
  {
    subject: AbilitySubject.Attachment,
    subjectLabel: 'ability.attachments',
    abilities: [
      { key: AttachmentAction.View, label: 'ability.view', default: true },
      { key: AttachmentAction.Create, label: 'ability.create', default: true },
      { key: AttachmentAction.Delete, label: 'ability.delete', default: true },
    ],
  },
  {
    subject: AbilitySubject.Role,
    subjectLabel: 'ability.roles',
    abilities: [
      { key: RoleAction.View, label: 'ability.view', default: false },
      { key: RoleAction.Create, label: 'ability.create', default: false },
      { key: RoleAction.Edit, label: 'ability.edit', default: false },
      { key: RoleAction.Delete, label: 'ability.delete', default: false },
    ],
  },
  {
    subject: AbilitySubject.Warehouse,
    subjectLabel: 'ability.warehouse_transfers',
    abilities: [
      {
        key: WarehouseTransferAction.VIEW,
        label: 'ability.view',
        default: true,
      },
      {
        key: WarehouseTransferAction.CREATE,
        label: 'ability.create',
        default: true,
      },
      {
        key: WarehouseTransferAction.EDIT,
        label: 'ability.edit',
        default: true,
      },
      {
        key: WarehouseTransferAction.DELETE,
        label: 'ability.delete',
        default: true,
      },
    ],
  },
];

/**
 * Retrieve the permissions subject.
 * @param {string} key
 * @returns {ISubjectAbilitiesSchema | null}
 */
export const getPermissionsSubject = (
  key: string,
): ISubjectAbilitiesSchema | null => {
  return AbilitySchema.find((subject) => subject.subject === key);
};

/**
 * Retrieve the permission subject ability.
 * @param {String} subjectKey
 * @param {string} abilityKey
 * @returns
 */
export const getPermissionAbility = (
  subjectKey: string,
  abilityKey: string,
): ISubjectAbilitySchema | null => {
  const subject = getPermissionsSubject(subjectKey);

  return subject?.abilities.find((ability) => ability.key === abilityKey);
};
