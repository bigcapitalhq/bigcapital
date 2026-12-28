import {
  ArrowTrendUpIcon,
  BookIcon,
  CartIcon,
  ChartPieIcon,
  ChatsIcon,
  CreditCardIcon,
  CubeIcon,
  FileIcon,
  GearIcon,
  HouseIcon,
  PiggyBankIcon,
  UsersIcon,
} from '@blueprintjs/icons/next';
import React from 'react';
import { DialogsName } from './dialogs';
import { FormattedMessage as T } from '@/components';
import {
  ReportsAction,
  AbilitySubject,
  ItemAction,
  InventoryAdjustmentAction,
  SaleEstimateAction,
  SaleInvoiceAction,
  RecurringInvoiceAction,
  SaleReceiptAction,
  PaymentReceiveAction,
  BillAction,
  PaymentMadeAction,
  CustomerAction,
  VendorAction,
  AccountAction,
  ManualJournalAction,
  RecurringJournalAction,
  ExpenseAction,
  CashflowAction,
  PreferencesAbility,
  TaxRateAction,
  BUDGET_VIEW_PERMISSION,
  BUDGET_VS_ACTUAL_PERMISSION,
  DOCUMENTS_VIEW_PERMISSION,
} from '@/constants/abilityOption';
import { Features } from '@/constants/features';
import {
  ISidebarMenuItemType,
  ISidebarMenuOverlayIds,
} from '@/containers/Dashboard/Sidebar/interfaces';

export interface SidebarMenuItemPermission {
  subject: string;
  ability: string;
}

export interface SidebarMenuItem {
  text: React.ReactNode;
  icon?: React.ReactElement;
  type: ISidebarMenuItemType;
  disabled?: boolean;
  href?: string;
  matchExact?: boolean;
  overlayId?: ISidebarMenuOverlayIds;
  dialogName?: DialogsName;
  divider?: boolean;
  feature?: string;
  permission?: SidebarMenuItemPermission | SidebarMenuItemPermission[];
  aiAssistant?: boolean;
  children?: SidebarMenuItem[];
}

export const SidebarMenu: SidebarMenuItem[] = [
  // ---------------
  // # Homepage
  // ---------------
  {
    text: <T id={'sidebar.homepage'} />,
    icon: <HouseIcon />,
    type: ISidebarMenuItemType.Link,
    disabled: false,
    href: '/',
    matchExact: true,
  },
  {
    text: <T id={'sidebar.ai_assistant'} />,
    icon: <ChatsIcon />,
    type: ISidebarMenuItemType.Link,
    disabled: false,
    href: '/ai',
    matchExact: true,
    aiAssistant: true,
  },
  // ---------------
  // # Sales & Inventory
  // ---------------
  {
    text: <T id={'sidebar.sales_inventory'} />,
    type: ISidebarMenuItemType.Group,
    children: [
      {
        text: <T id={'sidebar.items'} />,
        icon: <CubeIcon />,
        type: ISidebarMenuItemType.Overlay,
        overlayId: ISidebarMenuOverlayIds.Items,
        children: [
          {
            text: <T id={'sidebar.items'} />,
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: <T id={'sidebar.items'} />,
                href: '/items',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Item,
                  ability: ItemAction.View,
                },
              },
              {
                text: <T id={'sidebar.inventory_adjustments'} />,
                href: '/inventory-adjustments',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.InventoryAdjustment,
                  ability: InventoryAdjustmentAction.View,
                },
              },
              {
                text: <T id={'categories'} />,
                href: '/items/categories',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Item,
                  ability: ItemAction.View,
                },
              },
              {
                text: <T id={'sidebar.warehouse_transfer'} />,
                href: '/warehouses-transfers',
                type: ISidebarMenuItemType.Link,
                feature: Features.Warehouses,
              },
            ],
          },
          {
            text: <T id={'sidebar.new_tasks'} />,
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: <T id={'sidebar.new_inventory_item'} />,
                href: '/items/new',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Item,
                  ability: ItemAction.Create,
                },
              },
              {
                text: <T id={'sidebar.new_service'} />,
                href: '/items/new',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Item,
                  ability: ItemAction.Create,
                },
              },
              {
                text: <T id={'sidebar.new_item_category'} />,
                href: '/items/categories/new',
                type: ISidebarMenuItemType.Dialog,
                dialogName: DialogsName.ItemCategoryForm,
                permission: {
                  subject: AbilitySubject.Item,
                  ability: ItemAction.Create,
                },
              },
              {
                text: <T id={'sidebar.new_warehouse_transfer'} />,
                href: '/warehouses-transfers/new',
                type: ISidebarMenuItemType.Link,
                feature: Features.Warehouses,
              },
            ],
          },
        ],
      },
    ],
  },
  // ---------------
  // # Sales
  // ---------------
  {
    text: <T id={'sidebar.sales'} />,
    icon: <ArrowTrendUpIcon />,
    type: ISidebarMenuItemType.Overlay,
    overlayId: ISidebarMenuOverlayIds.Sales,
    children: [
      {
        text: <T id={'sidebar.sales'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.estimates'} />,
            href: '/estimates',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Estimate,
              ability: SaleEstimateAction.View,
            },
          },
          {
            text: <T id={'sidebar.invoices'} />,
            href: '/invoices',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Invoice,
              ability: SaleInvoiceAction.View,
            },
          },
          {
            text: <T id={'sidebar.recurring_invoices'} />,
            href: '/recurring-invoices',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.RecurringInvoice,
              ability: RecurringInvoiceAction.View,
            },
          },
          {
            text: <T id={'sidebar.receipts'} />,
            href: '/receipts',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Receipt,
              ability: SaleReceiptAction.View,
            },
          },
          {
            text: <T id={'sidebar.credit_notes'} />,
            href: '/credit-notes',
            type: ISidebarMenuItemType.Link,
          },
          {
            text: <T id={'sidebar.payments_received'} />,
            href: '/payments-received',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.PaymentReceive,
              ability: PaymentReceiveAction.View,
            },
          },
        ],
      },
      {
        text: <T id="sales_channels.title" />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id="sales_channels.transactions" />,
            href: '/sales-channels',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Preferences,
              ability: PreferencesAbility.Mutate,
            },
          },
          {
            text: <T id="sales_channels.connectors" />,
            href: '/sales-channels/connectors',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Preferences,
              ability: PreferencesAbility.Mutate,
            },
          },
        ],
      },
      {
        text: <T id={'sidebar.new_tasks'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.new_estimate'} />,
            href: '/estimates/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Estimate,
              ability: SaleEstimateAction.Create,
            },
          },
          {
            text: <T id={'sidebar.new_invoice'} />,
            href: '/invoices/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Invoice,
              ability: SaleInvoiceAction.Create,
            },
          },
          {
            text: <T id={'sidebar.new_receipt'} />,
            href: '/receipts/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Receipt,
              ability: SaleReceiptAction.Create,
            },
          },
          {
            text: <T id={'sidebar.new_credit_note'} />,
            href: '/credit-notes/new',
            type: ISidebarMenuItemType.Link,
          },
          {
            text: <T id={'sidebar.new_payment_received'} />,
            href: '/payment-received/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.PaymentReceive,
              ability: PaymentReceiveAction.Create,
            },
          },
        ],
      },
    ],
  },
  // ---------------
  // # Purchases
  // ---------------
  {
    text: <T id={'sidebar.purchases'} />,
    icon: <CartIcon />,
    type: ISidebarMenuItemType.Overlay,
    overlayId: ISidebarMenuOverlayIds.Purchases,
    children: [
      {
        text: <T id={'sidebar.purchases'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'bills'} />,
            href: '/bills',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Bill,
              ability: BillAction.View,
            },
          },
          {
            text: <T id={'sidebar_vendor_credits'} />,
            href: '/vendor-credits',
            type: ISidebarMenuItemType.Link,
          },
          {
            text: <T id={'payments_made'} />,
            href: '/payments-made',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.PaymentMade,
              ability: PaymentMadeAction.View,
            },
          },
        ],
      },
      {
        text: <T id={'sidebar.new_tasks'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.new_purchase_invoice'} />,
            href: '/bills/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Bill,
              ability: BillAction.Create,
            },
          },
          {
            text: <T id={'sidebar.new_vendor_credit'} />,
            href: '/vendor-credits/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Bill,
              ability: BillAction.Create,
            },
          },
          {
            text: <T id={'sidebar.new_payment_made'} />,
            href: '/payments-made/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.PaymentMade,
              ability: PaymentMadeAction.Create,
            },
          },
        ],
      },
    ],
  },
  // ---------------
  // # Contacts
  // ---------------
  {
    text: <T id={'sidebar.contacts'} />,
    icon: <UsersIcon />,
    type: ISidebarMenuItemType.Overlay,
    overlayId: ISidebarMenuOverlayIds.Contacts,
    children: [
      {
        text: <T id={'sidebar.contacts'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.customers'} />,
            href: '/customers',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Customer,
              ability: CustomerAction.View,
            },
          },
          {
            text: <T id={'sidebar.vendors'} />,
            href: '/vendors',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Vendor,
              ability: VendorAction.Create,
            },
          },
        ],
      },
      {
        text: <T id={'sidebar.new_tasks'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.new_customer'} />,
            href: '/customers/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Customer,
              ability: CustomerAction.View,
            },
          },
          {
            text: <T id={'sidebar.new_vendor'} />,
            href: '/vendors/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Vendor,
              ability: VendorAction.View,
            },
          },
        ],
      },
    ],
  },
  // ---------------
  // # Accounting
  // ---------------
  {
    text: <T id={'sidebar.accounting'} />,
    type: ISidebarMenuItemType.Group,
    children: [
      {
        text: <T id={'sidebar.financial'} />,
        icon: <BookIcon />,
        type: ISidebarMenuItemType.Overlay,
        overlayId: ISidebarMenuOverlayIds.Financial,
        children: [
          {
            text: <T id={'sidebar.financial'} />,
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: <T id={'sidebar.accounts_chart'} />,
                href: '/accounts',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Account,
                  ability: AccountAction.View,
                },
              },
              {
                text: <T id={'sidebar.manual_journals'} />,
                href: '/manual-journals',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.ManualJournal,
                  ability: ManualJournalAction.View,
                },
              },
              {
                text: <T id={'sidebar.budgets'} />,
                href: '/budgets',
                type: ISidebarMenuItemType.Link,
                feature: Features.Budgeting,
                permission: BUDGET_VIEW_PERMISSION,
              },
              {
                text: <T id={'sidebar.recurring_journals'} />,
                href: '/recurring-journals',
                type: ISidebarMenuItemType.Link,
                feature: Features.RecurringJournals,
                permission: {
                  subject: AbilitySubject.RecurringJournal,
                  ability: RecurringJournalAction.View,
                },
              },
              {
                text: <T id={'sidebar.transactions_locaking'} />,
                href: '/transactions-locking',
                type: ISidebarMenuItemType.Link,
              },
              {
                text: 'Tax Rates',
                href: '/tax-rates',
                type: ISidebarMenuItemType.Link,
                feature: Features.SalesTax,
                permission: {
                  subject: AbilitySubject.TaxRate,
                  ability: TaxRateAction.View,
                },
              },
            ],
          },
          {
            text: <T id={'sidebar.new_tasks'} />,
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: <T id={'sidebar.make_journal_entry'} />,
                href: '/make-journal-entry',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.ManualJournal,
                  ability: ManualJournalAction.Create,
                },
              },
            ],
          },
        ],
      },
    ],
  },
  // ---------------
  // # Cashflow
  // ---------------
  {
    text: <T id={'sidebar.banking'} />,
    icon: <PiggyBankIcon />,
    type: ISidebarMenuItemType.Overlay,
    overlayId: ISidebarMenuOverlayIds.Cashflow,
    children: [
      {
        text: <T id={'sidebar.banking'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.bank_accounts'} />,
            href: '/bank-accounts',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Cashflow,
              ability: CashflowAction.View,
            },
          },
          {
            text: <T id={'sidebar.reconcile'} />,
            href: '/reconcile',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Cashflow,
              ability: CashflowAction.Reconcile,
            },
          },
          {
            text: 'Rules',
            href: '/bank-rules',
            type: ISidebarMenuItemType.Link,
          },
        ],
      },
      {
        text: <T id={'sidebar.new_tasks'} />,
        type: ISidebarMenuItemType.Group,
        divider: true,
        children: [
          {
            text: <T id={'sidebar.add_money_in'} />,
            href: '/bank-accounts',
            type: ISidebarMenuItemType.Dialog,
            dialogName: DialogsName.MoneyInForm,
            permission: {
              subject: AbilitySubject.Cashflow,
              ability: CashflowAction.Create,
            },
          },
          {
            text: <T id={'sidebar.add_money_out'} />,
            href: '/bank-accounts',
            type: ISidebarMenuItemType.Dialog,
            dialogName: DialogsName.MoneyOutForm,
            permission: {
              subject: AbilitySubject.Cashflow,
              ability: CashflowAction.Create,
            },
          },
          {
            text: <T id={'sidebar.add_cash_account'} />,
            href: '/bank-accounts',
            type: ISidebarMenuItemType.Dialog,
            dialogName: DialogsName.AccountForm,
            permission: {
              subject: AbilitySubject.Cashflow,
              ability: CashflowAction.Create,
            },
          },
          {
            text: <T id={'sidebar.add_bank_account'} />,
            href: '/bank-accounts',
            type: ISidebarMenuItemType.Dialog,
            dialogName: DialogsName.AccountForm,
            permission: {
              subject: AbilitySubject.Cashflow,
              ability: CashflowAction.Create,
            },
          },
        ],
      },
    ],
  },
  // ---------------
  // # Expenses
  // ---------------
  {
    text: <T id={'sidebar.expenses'} />,
    icon: <CreditCardIcon />,
    type: ISidebarMenuItemType.Overlay,
    overlayId: ISidebarMenuOverlayIds.Expenses,
    children: [
      {
        text: <T id={'sidebar.expenses'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.expenses'} />,
            href: '/expenses',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Expense,
              ability: ExpenseAction.View,
            },
          },
        ],
      },
      {
        text: <T id={'sidebar.new_tasks'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.new_expense'} />,
            href: '/expenses/new',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Expense,
              ability: ExpenseAction.Create,
            },
          },
        ],
      },
    ],
  },
  {
    text: <T id="documents.title" />,
    icon: <FileIcon />,
    type: ISidebarMenuItemType.Link,
    href: '/documents',
    permission: DOCUMENTS_VIEW_PERMISSION,
  },
  // ---------------
  // # Reports
  // ---------------
  {
    text: <T id={'sidebar.reports'} />,
    icon: <ChartPieIcon />,
    type: ISidebarMenuItemType.Overlay,
    overlayId: ISidebarMenuOverlayIds.Reports,
    children: [
      {
        text: <T id={'sidebar.reports'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'all_reports'} />,
            href: '/financial-reports',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.ALL,
            },
          },
        ],
      },
      {
        text: <T id={'sidebar.finance'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.balance_sheet'} />,
            href: '/financial-reports/balance-sheet',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_BALANCE_SHEET,
            },
          },
          {
            text: <T id={'sidebar.trial_balance_sheet'} />,
            href: '/financial-reports/trial-balance-sheet',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_TRIAL_BALANCE_SHEET,
            },
          },
          {
            text: <T id={'sidebar.journal'} />,
            href: '/financial-reports/journal-sheet',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_JOURNAL,
            },
          },
          {
            text: <T id={'sidebar.general_ledger'} />,
            href: '/financial-reports/general-ledger',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_GENERAL_LEDGET,
            },
          },
          {
            text: <T id="report.reconciliation_status.title" />,
            href: '/financial-reports/reconciliation-status',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_RECONCILIATION_STATUS,
            },
          },
          {
            text: <T id={'sidebar.profit_loss_sheet'} />,
            href: '/financial-reports/profit-loss-sheet',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_PROFIT_LOSS,
            },
          },
          {
            text: <T id={'sidebar.cash_flow_statement'} />,
            href: '/financial-reports/cash-flow',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_CASHFLOW_ACCOUNT_TRANSACTION,
            },
          },
          {
            text: <T id={'sidebar.ar_aging_Summary'} />,
            href: '/financial-reports/receivable-aging-summary',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_AR_AGING_SUMMARY,
            },
          },
          {
            text: <T id={'sidebar.ap_aging_summary'} />,
            href: '/financial-reports/payable-aging-summary',
            type: ISidebarMenuItemType.Link,
            permission: {
              subject: AbilitySubject.Report,
              ability: ReportsAction.READ_AP_AGING_SUMMARY,
            },
          },
          {
            text: <T id={'sidebar.budget_vs_actual'} />,
            href: '/financial-reports/budget-vs-actual',
            type: ISidebarMenuItemType.Link,
            feature: Features.Budgeting,
            permission: [BUDGET_VIEW_PERMISSION, BUDGET_VS_ACTUAL_PERMISSION],
          },
        ],
      },
      {
        text: <T id={'sidebar.sales_purchases'} />,
        type: ISidebarMenuItemType.Group,
        children: [
          {
            text: <T id={'sidebar.sales_purchases'} />,
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: <T id={'sidebar.purchases_by_items'} />,
                type: ISidebarMenuItemType.Link,
                href: '/financial-reports/purchases-by-items',
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_PURCHASES_BY_ITEMS,
                },
              },
              {
                text: <T id="report.expense_details.title" />,
                type: ISidebarMenuItemType.Link,
                href: '/financial-reports/expense-details',
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_EXPENSE_DETAILS,
                },
              },
              {
                text: <T id={'sidebar.sales_by_items'} />,
                href: '/financial-reports/sales-by-items',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_SALES_BY_ITEMS,
                },
              },
              {
                text: <T id={'sidebar.customers_transactions'} />,
                href: '/financial-reports/transactions-by-customers',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_CUSTOMERS_TRANSACTIONS,
                },
              },
              {
                text: <T id={'sidebar.vendors_transactions'} />,
                href: '/financial-reports/transactions-by-vendors',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_VENDORS_TRANSACTIONS,
                },
              },
              {
                text: <T id={'sidebar.customers_balance_summary'} />,
                href: '/financial-reports/customers-balance-summary',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_CUSTOMERS_SUMMARY_BALANCE,
                },
              },
              {
                text: <T id={'sidebar.vendors_balance_summary'} />,
                href: '/financial-reports/vendors-balance-summary',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_VENDORS_SUMMARY_BALANCE,
                },
              },
            ],
          },
          {
            text: 'Taxes',
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: 'Sales Tax Liability Summary',
                href: '/financial-reports/sales-tax-liability-summary',
                type: ISidebarMenuItemType.Link,
                feature: Features.SalesTax,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_SALES_TAX_LIABILITY_SUMMARY,
                },
              },
            ],
          },
          {
            text: <T id={'sidebar.inventory'} />,
            type: ISidebarMenuItemType.Group,
            children: [
              {
                text: <T id={'sidebar.inventory_item_details'} />,
                href: '/financial-reports/inventory-item-details',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_INVENTORY_ITEM_DETAILS,
                },
              },
              {
                text: <T id={'sidebar.batch_details'} />,
                href: '/financial-reports/batch-details',
                type: ISidebarMenuItemType.Link,
                feature: Features.BatchTracking,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_BATCH_DETAILS,
                },
              },
              {
                text: <T id={'sidebar.inventory_valuation'} />,
                href: '/financial-reports/inventory-valuation',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_INVENTORY_VALUATION_SUMMARY,
                },
              },
              {
                text: <T id={'sidebar.inventory_summary'} />,
                href: '/financial-reports/inventory-summary',
                type: ISidebarMenuItemType.Link,
                permission: {
                  subject: AbilitySubject.Report,
                  ability: ReportsAction.READ_INVENTORY_SUMMARY,
                },
              },
            ],
          },
        ],
      },
    ],
  },
  {
    text: <T id={'sidebar.system'} />,
    type: ISidebarMenuItemType.Group,
    children: [
      {
        text: <T id={'sidebar.preferences'} />,
        icon: <GearIcon />,
        href: '/preferences',
        type: ISidebarMenuItemType.Link,
        permission: {
          subject: AbilitySubject.Preferences,
          ability: PreferencesAbility.Mutate,
        },
      },
    ],
  },
];
