// @ts-nocheck
import { lazy } from 'react';
import intl from 'react-intl-universal';
import {
  AbilitySubject,
  AuditLogAction,
  BudgetAction,
  BUDGET_VIEW_PERMISSION,
  BUDGET_VS_ACTUAL_PERMISSION,
  DOCUMENTS_VIEW_PERMISSION,
  ManualJournalAction,
  PreferencesAbility,
} from '@/constants/abilityOption';
import { Features } from '@/constants/features';
import { RESOURCES_TYPES } from '@/constants/resourcesTypes';

/*
 * The dashboard routes are built once and cached so the `React.lazy`
 * component references stay stable across renders. Building them on every
 * call (plain factory) recreates each lazy component type, which makes React
 * unmount and remount the matched page on any re-render — e.g. query-string
 * only navigations such as bank transactions tab switches.
 */
let cachedDashboardRoutes: ReturnType<typeof buildDashboardRoutes> | null =
  null;

const buildDashboardRoutes = () => [
  // Accounts.
  {
    path: '/accounts/import',
    component: lazy(() =>
      import('@/containers/Accounts/AccountsImport').then((m) => ({
        default: m.AccountsImport,
      })),
    ),
    breadcrumb: 'Accounts Import',
    pageTitle: 'Accounts Import',
  },
  {
    path: `/accounts`,
    component: lazy(() =>
      import('@/containers/Accounts/AccountsChart').then((m) => ({
        default: m.AccountsChart,
      })),
    ),
    breadcrumb: intl.get('accounts_chart'),
    hotkey: 'shift+a',
    pageTitle: intl.get('accounts_chart'),
    defaultSearchResource: RESOURCES_TYPES.ACCOUNT,
  },
  // Accounting.
  {
    path: `/make-journal-entry`,
    component: lazy(() =>
      import('@/containers/Accounting/MakeJournal/MakeJournalEntriesPage').then(
        (m) => ({ default: m.MakeJournalEntriesPage }),
      ),
    ),
    breadcrumb: intl.get('make_journal_entry'),
    hotkey: 'ctrl+shift+m',
    pageTitle: intl.get('new_journal'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.MANUAL_JOURNAL,
  },
  {
    path: '/manual-journals/templates/new',
    feature: Features.ManualJournalTemplates,
    component: lazy(() =>
      import('@/ee/journal-templates/containers/JournalTemplateFormPage').then(
        (m) => ({
          default: m.JournalTemplateFormPage,
        }),
      ),
    ),
    pageTitle: intl.get('journal_template.new'),
    backLink: '/manual-journals/templates',
    sidebarExpand: false,
    exact: true,
    permissions: [
      {
        ability: ManualJournalAction.View,
        subject: AbilitySubject.ManualJournal,
      },
      {
        ability: ManualJournalAction.Create,
        subject: AbilitySubject.ManualJournal,
      },
    ],
  },
  {
    path: '/manual-journals/templates/:id/edit',
    feature: Features.ManualJournalTemplates,
    component: lazy(() =>
      import('@/ee/journal-templates/containers/JournalTemplateFormPage').then(
        (m) => ({
          default: m.JournalTemplateFormPage,
        }),
      ),
    ),
    pageTitle: intl.get('journal_template.edit'),
    backLink: '/manual-journals/templates',
    sidebarExpand: false,
    exact: true,
    permissions: [
      {
        ability: ManualJournalAction.View,
        subject: AbilitySubject.ManualJournal,
      },
      {
        ability: ManualJournalAction.Edit,
        subject: AbilitySubject.ManualJournal,
      },
    ],
  },
  {
    path: '/manual-journals/templates',
    feature: Features.ManualJournalTemplates,
    component: lazy(() =>
      import('@/ee/journal-templates/containers/JournalTemplatesPage').then(
        (m) => ({
          default: m.JournalTemplatesPage,
        }),
      ),
    ),
    pageTitle: intl.get('journal_template.title'),
    backLink: '/manual-journals',
    exact: true,
    permissions: [
      {
        ability: ManualJournalAction.View,
        subject: AbilitySubject.ManualJournal,
      },
    ],
  },
  {
    path: `/manual-journals/:id/edit`,
    component: lazy(() =>
      import('@/containers/Accounting/MakeJournal/MakeJournalEntriesPage').then(
        (m) => ({ default: m.MakeJournalEntriesPage }),
      ),
    ),
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_journal'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.MANUAL_JOURNAL,
  },
  {
    path: `/manual-journals/import`,
    component: lazy(() =>
      import('@/containers/Accounting/ManualJournalsImport').then((m) => ({
        default: m.ManualJournalsImport,
      })),
    ),
    breadcrumb: intl.get('edit'),
    pageTitle: 'Manual Journals Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.MANUAL_JOURNAL,
  },
  {
    path: `/manual-journals`,
    component: lazy(() =>
      import('@/containers/Accounting/JournalsLanding/ManualJournalsList').then(
        (m) => ({ default: m.ManualJournalsList }),
      ),
    ),
    breadcrumb: intl.get('manual_journals'),
    hotkey: 'shift+m',
    pageTitle: intl.get('manual_journals'),
    defaultSearchResource: RESOURCES_TYPES.MANUAL_JOURNAL,
  },
  // Budgets.
  {
    path: `/budgets/:id/edit`,
    component: lazy(() =>
      import('@/ee/budgets/containers/BudgetForm/BudgetFormPage').then((m) => ({
        default: m.BudgetFormPage,
      })),
    ),
    breadcrumb: intl.get('budget.form.edit_title'),
    pageTitle: intl.get('budget.form.edit_title'),
    backLink: true,
    exact: true,
    sidebarExpand: false,
    feature: Features.Budgeting,
    permissions: [
      BUDGET_VIEW_PERMISSION,
      { ability: BudgetAction.Edit, subject: AbilitySubject.Budget },
    ],
  },
  {
    path: `/budgets/new`,
    component: lazy(() =>
      import('@/ee/budgets/containers/BudgetForm/BudgetFormPage').then((m) => ({
        default: m.BudgetFormPage,
      })),
    ),
    breadcrumb: intl.get('budget.form.new_title'),
    pageTitle: intl.get('budget.form.new_title'),
    backLink: true,
    exact: true,
    sidebarExpand: false,
    feature: Features.Budgeting,
    permissions: [
      BUDGET_VIEW_PERMISSION,
      { ability: BudgetAction.Create, subject: AbilitySubject.Budget },
    ],
  },
  {
    path: `/budgets/:id`,
    component: lazy(() =>
      import('@/ee/budgets/containers/BudgetDetails/BudgetDetailsPage').then(
        (m) => ({
          default: m.BudgetDetailsPage,
        }),
      ),
    ),
    breadcrumb: intl.get('budget.form.details'),
    pageTitle: intl.get('budget.form.details'),
    backLink: true,
    exact: true,
    sidebarExpand: false,
    feature: Features.Budgeting,
    permissions: [BUDGET_VIEW_PERMISSION],
  },
  {
    path: `/budgets`,
    component: lazy(() =>
      import('@/ee/budgets/containers/BudgetsLanding/BudgetsList').then(
        (m) => ({
          default: m.BudgetsList,
        }),
      ),
    ),
    breadcrumb: intl.get('budgets'),
    pageTitle: intl.get('budgets'),
    feature: Features.Budgeting,
    permissions: [BUDGET_VIEW_PERMISSION],
  },
  {
    path: `/item/categories/import`,
    component: lazy(() =>
      import('@/containers/ItemsCategories/ItemCategoriesImport').then((m) => ({
        default: m.ItemCategoriesImport,
      })),
    ),
    backLink: true,
    pageTitle: 'Item Categories Import',
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },
  {
    path: `/items/categories`,
    component: lazy(() =>
      import('@/containers/ItemsCategories/ItemCategoriesList').then((m) => ({
        default: m.ItemCategoriesList,
      })),
    ),
    breadcrumb: intl.get('categories'),
    pageTitle: intl.get('categories'),
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },
  // Items.
  {
    path: `/items/import`,
    component: lazy(() =>
      import('@/containers/Items/ItemsImportPage').then((m) => ({
        default: m.ItemsImportpage,
      })),
    ),
    backLink: true,
    pageTitle: 'Items Import',
    defaultSearchResource: RESOURCES_TYPES.CUSTOMER,
  },

  {
    path: `/items/:id/edit`,
    component: lazy(() =>
      import('@/containers/Items/ItemFormPage').then((m) => ({
        default: m.ItemFormPage,
      })),
    ),
    name: 'item-edit',
    breadcrumb: intl.get('edit_item'),
    pageTitle: intl.get('edit_item'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },
  {
    path: `/items/new?duplicate=/:id`,
    component: lazy({
      loader: () => import('@/containers/Items/ItemFormPage'),
    }),
    breadcrumb: intl.get('duplicate_item'),
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },
  {
    path: `/items/new`,
    component: lazy(() =>
      import('@/containers/Items/ItemFormPage').then((m) => ({
        default: m.ItemFormPage,
      })),
    ),
    name: 'item-new',
    breadcrumb: intl.get('new_item'),
    hotkey: 'ctrl+shift+w',
    pageTitle: intl.get('new_item'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },
  {
    path: `/items`,
    component: lazy(() =>
      import('@/containers/Items/ItemsList').then((m) => ({
        default: m.ItemsList,
      })),
    ),
    breadcrumb: intl.get('items'),
    hotkey: 'shift+w',
    pageTitle: intl.get('items'),
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },

  // Inventory adjustments.
  {
    path: `/inventory-adjustments`,
    component: lazy(() =>
      import('@/containers/InventoryAdjustments/InventoryAdjustmentList').then(
        (m) => ({ default: m.InventoryAdjustmentList }),
      ),
    ),
    breadcrumb: intl.get('inventory_adjustments'),
    pageTitle: intl.get('inventory_adjustments'),
    defaultSearchResource: RESOURCES_TYPES.ITEM,
  },

  // Warehouse Transfer.
  {
    path: `/warehouses-transfers/:id/edit`,
    component: lazy(() =>
      import(
        '@/containers/WarehouseTransfers/WarehouseTransferForm/WarehouseTransferFormPage'
      ).then((m) => ({ default: m.WarehouseTransferFormPage })),
    ),
    name: 'warehouse-transfer-edit',
    pageTitle: intl.get('warehouse_transfer.label.edit_warehouse_transfer'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/warehouses-transfers/new`,
    component: lazy(() =>
      import(
        '@/containers/WarehouseTransfers/WarehouseTransferForm/WarehouseTransferFormPage'
      ).then((m) => ({ default: m.WarehouseTransferFormPage })),
    ),
    name: 'warehouses-transfer-new',
    pageTitle: intl.get('warehouse_transfer.label.new_warehouse_transfer'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/warehouses-transfers`,
    component: lazy(() =>
      import(
        '@/containers/WarehouseTransfers/WarehouseTransfersLanding/WarehouseTransfersList'
      ).then((m) => ({ default: m.WarehouseTransfersList })),
    ),
    pageTitle: intl.get('warehouse_transfer.label.warehouse_transfer'),
    // defaultSearchResource: RESOURCES_TYPES.ITEM,
  },

  {
    path: '/documents',
    component: lazy(
      /**
       * Load the document library only when it is opened.
       */
      () => import('@/containers/Documents/DocumentsPage'),
    ),
    breadcrumb: intl.get('documents.title'),
    pageTitle: intl.get('documents.title'),
    permissions: [DOCUMENTS_VIEW_PERMISSION],
    exact: true,
  },

  // Financial Reports.
  {
    path: '/financial-reports/reconciliation-status',
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/ReconciliationStatus/ReconciliationStatus'
      ).then((m) => ({ default: m.ReconciliationStatus })),
    ),
    breadcrumb: intl.get('report.reconciliation_status.title'),
    pageTitle: intl.get('report.reconciliation_status.title'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/general-ledger`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/GeneralLedger/GeneralLedger'
      ).then((m) => ({ default: m.GeneralLedger })),
    ),
    breadcrumb: intl.get('general_ledger'),
    hint: intl.get('reports_every_transaction_going_in_and_out_of_your'),
    hotkey: 'shift+4',
    pageTitle: intl.get('general_ledger'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/balance-sheet`,
    component: lazy(() =>
      import('@/containers/FinancialStatements/BalanceSheet/BalanceSheet').then(
        (m) => ({ default: m.BalanceSheet }),
      ),
    ),
    breadcrumb: intl.get('balance_sheet'),
    hint: intl.get('reports_a_company_s_assets_liabilities_and_shareholders'),
    hotkey: 'shift+1',
    pageTitle: intl.get('balance_sheet'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/trial-balance-sheet`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/TrialBalanceSheet/TrialBalanceSheet'
      ).then((m) => ({ default: m.TrialBalanceSheet })),
    ),
    breadcrumb: intl.get('trial_balance_sheet'),
    hint: intl.get('summarizes_the_credit_and_debit_balance_of_each_account'),
    hotkey: 'shift+5',
    pageTitle: intl.get('trial_balance_sheet'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/profit-loss-sheet`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/ProfitLossSheet/ProfitLossSheet'
      ).then((mod) => ({ default: mod.ProfitLossSheet })),
    ),
    breadcrumb: intl.get('profit_loss_sheet'),
    hint: intl.get('reports_the_revenues_costs_and_expenses'),
    hotkey: 'shift+2',
    pageTitle: intl.get('profit_loss_sheet'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: '/financial-reports/receivable-aging-summary',
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/ARAgingSummary/ARAgingSummary'
      ).then((m) => ({ default: m.ARAgingSummary })),
    ),
    breadcrumb: intl.get('receivable_aging_summary'),
    hint: intl.get('summarize_total_unpaid_balances_of_customers_invoices'),
    pageTitle: intl.get('receivable_aging_summary'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: '/financial-reports/payable-aging-summary',
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/APAgingSummary/APAgingSummary'
      ).then((m) => ({ default: m.APAgingSummary })),
    ),
    breadcrumb: intl.get('payable_aging_summary'),
    hint: intl.get('summarize_total_unpaid_balances_of_vendors_purchase'),
    pageTitle: intl.get('payable_aging_summary'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/journal-sheet`,
    component: lazy(() =>
      import('@/containers/FinancialStatements/Journal/Journal').then((m) => ({
        default: m.Journal,
      })),
    ),
    breadcrumb: intl.get('journal_sheet'),
    hint: intl.get('the_debit_and_credit_entries_of_system_transactions'),
    hotkey: 'shift+3',
    pageTitle: intl.get('journal_sheet'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/financial-reports/purchases-by-items`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/PurchasesByItems/PurchasesByItems'
      ).then((m) => ({ default: m.PurchasesByItems })),
    ),
    breadcrumb: intl.get('purchases_by_items'),
    // hotkey: '',
    pageTitle: intl.get('purchases_by_items'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: '/financial-reports/expense-details',
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/ExpenseDetails/ExpenseDetails'
      ).then((m) => ({ default: m.ExpenseDetails })),
    ),
    breadcrumb: intl.get('report.expense_details.title'),
    pageTitle: intl.get('report.expense_details.title'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/sales-by-items`,
    component: lazy(() =>
      import('@/containers/FinancialStatements/SalesByItems/SalesByItems').then(
        (m) => ({ default: m.SalesByItems }),
      ),
    ),
    breadcrumb: intl.get('sales_by_items'),
    pageTitle: intl.get('sales_by_items'),
    hint: intl.get(
      'summarize_the_business_s_sold_items_quantity_income_and_average_income_rate',
    ),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/inventory-valuation`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/InventoryValuation/InventoryValuation'
      ).then((m) => ({ default: m.InventoryValuation })),
    ),
    breadcrumb: intl.get('inventory_valuation'),
    hint: intl.get('summerize_your_transactions_for_each_inventory_item'),
    pageTitle: intl.get('inventory_valuation'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/inventory-summary`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/InventorySummary/InventorySummary'
      ).then((m) => ({ default: m.InventorySummary })),
    ),
    breadcrumb: intl.get('inventory_summary'),
    hint: intl.get('summerize_the_stock_movements_of_each_inventory_item'),
    pageTitle: intl.get('inventory_summary'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/customers-balance-summary`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/CustomersBalanceSummary/CustomersBalanceSummary'
      ).then((m) => ({ default: m.CustomersBalanceSummary })),
    ),
    breadcrumb: intl.get('customers_balance_summary'),
    hint: intl.get('summerize_how_much_each_customer_owes_your_business'),
    pageTitle: intl.get('customers_balance_summary'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/vendors-balance-summary`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/VendorsBalanceSummary/VendorsBalanceSummary'
      ).then((m) => ({ default: m.VendorsBalanceSummary })),
    ),
    breadcrumb: intl.get('vendors_balance_summary'),
    hint: intl.get('summerize_the_total_amount_your_business_owes_each_vendor'),
    pageTitle: intl.get('vendors_balance_summary'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/transactions-by-customers`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/CustomersTransactions/CustomersTransactions'
      ).then((m) => ({ default: m.CustomersTransactions })),
    ),
    breadcrumb: intl.get('customers_transactions'),
    hint: intl.get(
      'reports_every_transaction_going_in_and_out_of_each_customer',
    ),
    pageTitle: intl.get('customers_transactions'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/transactions-by-vendors`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/VendorsTransactions/VendorsTransactions'
      ).then((m) => ({ default: m.VendorsTransactions })),
    ),
    breadcrumb: intl.get('vendors_transactions'),
    hint: intl.get(
      'reports_every_transaction_going_in_and_out_of_each_vendor_supplier',
    ),
    pageTitle: intl.get('vendors_transactions'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/cash-flow`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/CashFlowStatement/CashFlowStatement'
      ).then((m) => ({ default: m.CashFlowStatement })),
    ),
    breadcrumb: intl.get('cash_flow_statement'),
    hint: intl.get('reports_inflow_and_outflow_of_cash_and_cash_equivalents'),
    pageTitle: intl.get('cash_flow_statement'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/inventory-item-details`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/InventoryItemDetails/InventoryItemDetails'
      ).then((m) => ({ default: m.InventoryItemDetails })),
    ),
    breadcrumb: intl.get('inventory_item_details'),
    hint: intl.get('reports_every_transaction_going_in_and_out_of_your_items'),
    pageTitle: intl.get('inventory_item_details'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/batch-details`,
    component: lazy(() =>
      import('@/ee/batches/containers/BatchDetails/BatchDetails').then((m) => ({
        default: m.BatchDetails,
      })),
    ),
    breadcrumb: intl.get('batch_details'),
    hint: intl.get('batch_details_desc'),
    pageTitle: intl.get('batch_details'),
    backLink: true,
    sidebarExpand: false,
    feature: Features.BatchTracking,
  },
  {
    path: `/financial-reports/realized-gain-loss`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/RealizedGainOrLoss/RealizedGainOrLoss'
      ).then((m) => ({ default: m.RealizedGainOrLoss })),
    ),
    breadcrumb: intl.get('realized_gain_or_loss.label'),
    pageTitle: intl.get('realized_gain_or_loss.label'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: `/financial-reports/unrealized-gain-loss`,
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/UnrealizedGainOrLoss/UnrealizedGainOrLoss'
      ).then((m) => ({ default: m.UnrealizedGainOrLoss })),
    ),
    breadcrumb: intl.get('unrealized_gain_or_loss.label'),
    pageTitle: intl.get('unrealized_gain_or_loss.label'),
    backLink: true,
    sidebarExpand: false,
  },
  {
    path: '/financial-reports/sales-tax-liability-summary',
    component: lazy(() =>
      import(
        '@/containers/FinancialStatements/SalesTaxLiabilitySummary/SalesTaxLiabilitySummary'
      ).then((m) => ({ default: m.SalesTaxLiabilitySummary })),
    ),
    breadcrumb: 'Sales Tax Liability Summary',
    pageTitle: 'Sales Tax Liability Summary',
    backLink: true,
    sidebarExpand: false,
    feature: Features.SalesTax,
  },
  {
    path: `/financial-reports/audit-log`,
    component: lazy(() =>
      import('@/containers/FinancialStatements/AuditLog/AuditLogReport').then(
        (m) => ({ default: m.AuditLogReport }),
      ),
    ),
    breadcrumb: intl.get('audit_log_report'),
    pageTitle: intl.get('audit_log_report'),
    backLink: true,
    sidebarExpand: false,
    feature: Features.AuditLogs,
    permissions: [
      { ability: AuditLogAction.View, subject: AbilitySubject.AuditLog },
    ],
  },
  {
    path: `/financial-reports/budget-vs-actual`,
    component: lazy(() =>
      import('@/ee/budgets/containers/BudgetVsActual/BudgetVsActual').then(
        (m) => ({ default: m.BudgetVsActual }),
      ),
    ),
    breadcrumb: intl.get('budget_vs_actual_report'),
    pageTitle: intl.get('budget_vs_actual_report'),
    backLink: true,
    sidebarExpand: false,
    feature: Features.Budgeting,
    permissions: [BUDGET_VIEW_PERMISSION, BUDGET_VS_ACTUAL_PERMISSION],
  },
  {
    path: '/financial-reports',
    component: lazy(() =>
      import('@/containers/FinancialStatements/FinancialReports').then((m) => ({
        default: m.FinancialReports,
      })),
    ),
    breadcrumb: intl.get('financial_reports'),
    pageTitle: intl.get('reports'),
  },
  // Expenses.
  {
    path: `/expenses/import`,
    component: lazy(() =>
      import('@/containers/Expenses/ExpensesImport').then((m) => ({
        default: m.ExpensesImport,
      })),
    ),
    breadcrumb: 'Expenses Import',
    hotkey: 'ctrl+shift+x',
    pageTitle: 'Expenses Import',
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/expenses/new`,
    component: lazy(() =>
      import('@/containers/Expenses/ExpenseForm/ExpenseFormPage').then((m) => ({
        default: m.ExpenseFormPage,
      })),
    ),
    breadcrumb: intl.get('expenses'),
    hotkey: 'ctrl+shift+x',
    pageTitle: intl.get('new_expense'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/expenses/:id/edit`,
    component: lazy(() =>
      import('@/containers/Expenses/ExpenseForm/ExpenseFormPage').then((m) => ({
        default: m.ExpenseFormPage,
      })),
    ),
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_expense'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/expenses`,
    component: lazy(() =>
      import('@/containers/Expenses/ExpensesLanding/ExpensesList').then(
        (m) => ({ default: m.ExpensesList }),
      ),
    ),
    breadcrumb: intl.get('expenses'),
    pageTitle: intl.get('expenses'),
    hotkey: 'shift+x',
  },
  // Customers
  {
    path: `/customers/import`,
    component: lazy(() =>
      import('@/containers/Customers/CustomersImport').then((m) => ({
        default: m.CustomersImport,
      })),
    ),
    backLink: true,
    pageTitle: 'Customers Import',
    defaultSearchResource: RESOURCES_TYPES.CUSTOMER,
  },
  {
    path: `/customers/:id/edit`,
    component: lazy(() =>
      import('@/containers/Customers/CustomerForm/CustomerFormPage').then(
        (m) => ({ default: m.CustomerFormPage }),
      ),
    ),
    name: 'customer-edit',
    breadcrumb: intl.get('edit_customer'),
    pageTitle: intl.get('edit_customer'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.CUSTOMER,
  },
  {
    path: `/customers/new`,
    component: lazy(() =>
      import('@/containers/Customers/CustomerForm/CustomerFormPage').then(
        (m) => ({ default: m.CustomerFormPage }),
      ),
    ),
    name: 'customer-new',
    breadcrumb: intl.get('new_customer'),
    hotkey: 'ctrl+shift+c',
    pageTitle: intl.get('new_customer'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.CUSTOMER,
  },
  {
    path: `/customers`,
    component: lazy(() =>
      import('@/containers/Customers/CustomersLanding/CustomersList').then(
        (m) => ({ default: m.CustomersList }),
      ),
    ),
    breadcrumb: intl.get('customers'),
    hotkey: 'shift+c',
    pageTitle: intl.get('customers'),
    defaultSearchResource: RESOURCES_TYPES.CUSTOMER,
  },
  {
    path: `/customers/contact_duplicate=/:id`,
    component: lazy(() =>
      import('@/containers/Customers/CustomerForm/CustomerFormPage').then(
        (m) => ({ default: m.CustomerFormPage }),
      ),
    ),
    name: 'duplicate-customer',
    breadcrumb: intl.get('duplicate_customer'),
    pageTitle: intl.get('new_customer'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.CUSTOMER,
  },

  // Vendors
  {
    path: `/vendors/import`,
    component: lazy(() =>
      import('@/containers/Vendors/VendorsImport').then((m) => ({
        default: m.VendorsImport,
      })),
    ),
    backLink: true,
    pageTitle: 'Vendors Import',
    defaultSearchResource: RESOURCES_TYPES.VENDOR,
  },
  {
    path: `/vendors/:id/edit`,
    component: lazy(() =>
      import('@/containers/Vendors/VendorForm/VendorFormPage').then(
        (module) => ({ default: module.VendorFormPage }),
      ),
    ),
    name: 'vendor-edit',
    breadcrumb: intl.get('edit_vendor'),
    pageTitle: intl.get('edit_vendor'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.VENDOR,
  },
  {
    path: `/vendors/new`,
    component: lazy(() =>
      import('@/containers/Vendors/VendorForm/VendorFormPage').then(
        (module) => ({ default: module.VendorFormPage }),
      ),
    ),
    name: 'vendor-new',
    breadcrumb: intl.get('new_vendor'),
    hotkey: 'ctrl+shift+v',
    pageTitle: intl.get('new_vendor'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.VENDOR,
  },
  {
    path: `/vendors`,
    component: lazy(() =>
      import('@/containers/Vendors/VendorsLanding/VendorsList').then((m) => ({
        default: m.VendorsList,
      })),
    ),
    breadcrumb: intl.get('vendors'),
    hotkey: 'shift+v',
    pageTitle: intl.get('vendors'),
    defaultSearchResource: RESOURCES_TYPES.VENDOR,
  },
  {
    path: `/vendors/contact_duplicate=/:id`,
    component: lazy(
      () => import('@/containers/Vendors/VendorForm/VendorFormPage'),
    ),
    name: 'duplicate-vendor',
    breadcrumb: intl.get('duplicate_vendor'),
    pageTitle: intl.get('new_vendor'),
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.VENDOR,
  },

  {
    path: '/sales-channels/connectors',
    component: lazy(
      /**
       * Loads the store integration only when the connection list is opened.
       */
      () => import('@/containers/Sales/SalesChannels/ConnectorsPage'),
    ),
    name: 'sales-channel-connectors',
    breadcrumb: intl.get('sales_channels.connectors'),
    pageTitle: intl.get('sales_channels.connectors'),
    permissions: [
      {
        ability: PreferencesAbility.Mutate,
        subject: AbilitySubject.Preferences,
      },
    ],
  },

  {
    path: '/sales-channels',
    component: lazy(
      /**
       * Loads the store integration only when its register is opened.
       */
      () => import('@/containers/Sales/SalesChannels/SalesChannelsPage'),
    ),
    name: 'sales-channels',
    breadcrumb: intl.get('sales_channels.transactions'),
    pageTitle: intl.get('sales_channels.transactions'),
    permissions: [
      {
        ability: PreferencesAbility.Mutate,
        subject: AbilitySubject.Preferences,
      },
    ],
  },

  // Estimates
  {
    path: `/estimates/import`,
    component: lazy(() =>
      import('@/containers/Sales/Estimates/EstimatesImport').then((m) => ({
        default: m.EstimatesImport,
      })),
    ),
    name: 'estimate-edit',
    breadcrumb: 'Estimates Import',
    pageTitle: 'Estimates Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.ESTIMATE,
  },
  {
    path: `/estimates/:id/edit`,
    component: lazy(() =>
      import('@/containers/Sales/Estimates/EstimateForm/EstimateFormPage').then(
        (m) => ({ default: m.EstimateFormPage }),
      ),
    ),
    name: 'estimate-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_estimate'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.ESTIMATE,
  },
  {
    path: `/invoices/new?from_estimate_id=/:id`,
    component: lazy(() =>
      import('@/containers/Sales/Estimates/EstimateForm/EstimateFormPage').then(
        (m) => ({ default: m.EstimateFormPage }),
      ),
    ),
    name: 'convert-to-invoice',
    breadcrumb: intl.get('new_estimate'),
    pageTitle: intl.get('new_estimate'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.INVOICE,
  },
  {
    path: `/estimates/new`,
    component: lazy(() =>
      import('@/containers/Sales/Estimates/EstimateForm/EstimateFormPage').then(
        (m) => ({ default: m.EstimateFormPage }),
      ),
    ),
    name: 'estimate-new',
    breadcrumb: intl.get('new_estimate'),
    hotkey: 'ctrl+shift+e',
    pageTitle: intl.get('new_estimate'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.ESTIMATE,
  },
  {
    path: `/estimates`,
    component: lazy(() =>
      import(
        '@/containers/Sales/Estimates/EstimatesLanding/EstimatesList'
      ).then((m) => ({ default: m.EstimatesList })),
    ),
    name: 'estimates-list',
    breadcrumb: intl.get('estimates'),
    hotkey: 'shift+e',
    pageTitle: intl.get('estimates'),
    defaultSearchResource: RESOURCES_TYPES.ESTIMATE,
  },

  // Invoices.
  {
    path: `/invoices/import`,
    component: lazy(() =>
      import('@/containers/Sales/Invoices/InvoicesImport').then((m) => ({
        default: m.InvoicesImport,
      })),
    ),
    name: 'invoice-edit',
    breadcrumb: 'Invoices Import',
    pageTitle: 'Invoices Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.INVOICE,
  },
  {
    path: `/invoices/:id/edit`,
    component: lazy(() =>
      import('@/containers/Sales/Invoices/InvoiceForm/InvoiceFormPage').then(
        (m) => ({ default: m.InvoiceFormPage }),
      ),
    ),
    name: 'invoice-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_invoice'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.INVOICE,
  },
  {
    path: `/invoices/new`,
    component: lazy(() =>
      import('@/containers/Sales/Invoices/InvoiceForm/InvoiceFormPage').then(
        (m) => ({ default: m.InvoiceFormPage }),
      ),
    ),
    name: 'invoice-new',
    breadcrumb: intl.get('new_invoice'),
    hotkey: 'ctrl+shift+i',
    pageTitle: intl.get('new_invoice'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.INVOICE,
  },
  {
    path: `/invoices`,
    component: lazy(() =>
      import('@/containers/Sales/Invoices/InvoicesLanding/InvoicesList').then(
        (m) => ({ default: m.InvoicesList }),
      ),
    ),
    breadcrumb: intl.get('invoices'),
    hotkey: 'shift+i',
    pageTitle: intl.get('invoices'),
    defaultSearchResource: RESOURCES_TYPES.INVOICE,
  },
  // Recurring Invoices.
  {
    path: `/recurring-invoices/:id/edit`,
    component: lazy(() =>
      import(
        '@/containers/Sales/RecurringInvoices/RecurringInvoiceForm/RecurringInvoiceFormPage'
      ).then((m) => ({ default: m.RecurringInvoiceFormPage })),
    ),
    name: 'recurring-invoice-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_recurring_invoice'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/recurring-invoices/new`,
    component: lazy(() =>
      import(
        '@/containers/Sales/RecurringInvoices/RecurringInvoiceForm/RecurringInvoiceFormPage'
      ).then((m) => ({ default: m.RecurringInvoiceFormPage })),
    ),
    name: 'recurring-invoice-new',
    breadcrumb: intl.get('new_recurring_invoice'),
    pageTitle: intl.get('new_recurring_invoice'),
    sidebarExpand: false,
    backLink: true,
  },
  {
    path: `/recurring-invoices`,
    component: lazy(() =>
      import(
        '@/containers/Sales/RecurringInvoices/RecurringInvoicesLanding/RecurringInvoicesList'
      ).then((m) => ({ default: m.RecurringInvoicesList })),
    ),
    breadcrumb: intl.get('recurring_invoices'),
    pageTitle: intl.get('recurring_invoices'),
  },

  // Recurring Journals.
  {
    path: `/recurring-journals/:id/edit`,
    component: lazy(() =>
      import(
        '@/ee/recurring-journals/containers/RecurringJournalForm/RecurringJournalFormPage'
      ).then((m) => ({ default: m.RecurringJournalFormPage })),
    ),
    name: 'recurring-journal-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_recurring_journal'),
    sidebarExpand: false,
    backLink: true,
    feature: Features.RecurringJournals,
  },
  {
    path: `/recurring-journals/new`,
    component: lazy(() =>
      import(
        '@/ee/recurring-journals/containers/RecurringJournalForm/RecurringJournalFormPage'
      ).then((m) => ({ default: m.RecurringJournalFormPage })),
    ),
    name: 'recurring-journal-new',
    breadcrumb: intl.get('new_recurring_journal'),
    pageTitle: intl.get('new_recurring_journal'),
    sidebarExpand: false,
    backLink: true,
    feature: Features.RecurringJournals,
  },
  {
    path: `/recurring-journals`,
    component: lazy(() =>
      import(
        '@/ee/recurring-journals/containers/RecurringJournalsLanding/RecurringJournalsList'
      ).then((m) => ({ default: m.RecurringJournalsList })),
    ),
    breadcrumb: intl.get('recurring_journals'),
    pageTitle: intl.get('recurring_journals'),
    feature: Features.RecurringJournals,
  },

  // Sales Receipts.
  {
    path: `/receipts/import`,
    component: lazy(() =>
      import('@/containers/Sales/Receipts/SaleReceiptsImport').then((m) => ({
        default: m.ReceiptsImport,
      })),
    ),
    name: 'receipt-import',
    breadcrumb: 'Receipts Import',
    pageTitle: 'Receipts Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.RECEIPT,
  },
  {
    path: `/receipts/:id/edit`,
    component: lazy(() =>
      import('@/containers/Sales/Receipts/ReceiptForm/ReceiptFormPage').then(
        (m) => ({ default: m.ReceiptFormPage }),
      ),
    ),
    name: 'receipt-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_receipt'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.RECEIPT,
  },
  {
    path: `/receipts/new`,
    component: lazy(() =>
      import('@/containers/Sales/Receipts/ReceiptForm/ReceiptFormPage').then(
        (m) => ({ default: m.ReceiptFormPage }),
      ),
    ),
    name: 'receipt-new',
    breadcrumb: intl.get('new_receipt'),
    hotkey: 'ctrl+shift+r',
    pageTitle: intl.get('new_receipt'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.RECEIPT,
  },
  {
    path: `/receipts`,
    component: lazy(() =>
      import('@/containers/Sales/Receipts/ReceiptsLanding/ReceiptsList').then(
        (m) => ({ default: m.ReceiptsList }),
      ),
    ),
    breadcrumb: intl.get('receipts'),
    hotkey: 'shift+r',
    pageTitle: intl.get('receipts'),
    defaultSearchResource: RESOURCES_TYPES.RECEIPT,
  },

  // Sales Credit notes.
  {
    path: `/credit-notes/import`,
    component: lazy(() =>
      import('@/containers/Sales/CreditNotes/CreditNotesImport').then((m) => ({
        default: m.CreditNotesImport,
      })),
    ),
    name: 'credit-note-import',
    breadcrumb: 'Credit Notes Import',
    pageTitle: 'Credit Notes Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.CREDIT_NOTE,
  },
  {
    path: `/credit-notes/:id/edit`,
    component: lazy(() =>
      import(
        '@/containers/Sales/CreditNotes/CreditNoteForm/CreditNoteFormPage'
      ).then((m) => ({ default: m.CreditNoteFormPage })),
    ),
    name: 'credit-note-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('credit_note.label.edit_credit_note'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.CREDIT_NOTE,
  },
  {
    path: `/credit-notes/new/?from_invoice_id=/:id`,
    component: lazy(() =>
      import(
        '@/containers/Sales/CreditNotes/CreditNoteForm/CreditNoteFormPage'
      ).then((m) => ({ default: m.CreditNoteFormPage })),
    ),
    name: 'credit-note-new',
    breadcrumb: intl.get('credit_note.label.new_credit_note'),
    backLink: true,
    sidebarExpand: false,
    pageTitle: intl.get('credit_note.label.new_credit_note'),
    defaultSearchResource: RESOURCES_TYPES.CREDIT_NOTE,
  },
  {
    path: '/credit-notes/new',
    component: lazy(() =>
      import(
        '@/containers/Sales/CreditNotes/CreditNoteForm/CreditNoteFormPage'
      ).then((m) => ({ default: m.CreditNoteFormPage })),
    ),
    name: 'credit-note-new',
    breadcrumb: intl.get('credit_note.label.new_credit_note'),
    backLink: true,
    sidebarExpand: false,
    pageTitle: intl.get('credit_note.label.new_credit_note'),
    defaultSearchResource: RESOURCES_TYPES.CREDIT_NOTE,
  },
  {
    path: '/credit-notes',
    component: lazy(() =>
      import(
        '@/containers/Sales/CreditNotes/CreditNotesLanding/CreditNotesList'
      ).then((m) => ({ default: m.CreditNotesList })),
    ),
    breadcrumb: intl.get('credit_note.label_create_note'),
    pageTitle: intl.get('credit_note.label_create_note'),
    defaultSearchResource: RESOURCES_TYPES.CREDIT_NOTE,
  },
  // Payment receives
  {
    path: `/payments-received/import`,
    component: lazy(() =>
      import('@/containers/Sales/PaymentsReceived/PaymentsReceivedImport').then(
        (m) => ({ default: m.PaymentsReceiveImport }),
      ),
    ),
    name: 'payment-receive-import',
    breadcrumb: 'Payments Received Import',
    pageTitle: 'Payments Received Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_RECEIVE,
  },
  {
    path: `/payments-received/:id/edit`,
    component: lazy(() =>
      import(
        '@/containers/Sales/PaymentsReceived/PaymentReceiveForm/PaymentReceiveFormPage'
      ).then((m) => ({ default: m.PaymentReceiveFormPage })),
    ),
    name: 'payment-receive-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_payment_received'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_RECEIVE,
  },
  {
    path: `/payment-received/new`,
    component: lazy(() =>
      import(
        '@/containers/Sales/PaymentsReceived/PaymentReceiveForm/PaymentReceiveFormPage'
      ).then((m) => ({ default: m.PaymentReceiveFormPage })),
    ),
    name: 'payment-receive-new',
    breadcrumb: intl.get('new_payment_received'),
    pageTitle: intl.get('new_payment_received'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_RECEIVE,
  },
  {
    path: `/payments-received`,
    component: lazy(() =>
      import(
        '@/containers/Sales/PaymentsReceived/PaymentsLanding/PaymentsReceivedList'
      ).then((m) => ({ default: m.PaymentsReceivedList })),
    ),
    breadcrumb: intl.get('payments_received'),
    pageTitle: intl.get('payments_received'),
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_RECEIVE,
  },

  // Bills
  {
    path: `/bills/import`,
    component: lazy(() =>
      import('@/containers/Purchases/Bills/BillImport').then((m) => ({
        default: m.BillsImport,
      })),
    ),
    name: 'bill-edit',
    // breadcrumb: intl.get('edit'),
    pageTitle: 'Bills Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.BILL,
  },
  {
    path: `/bills/:id/edit`,
    component: lazy(() =>
      import('@/containers/Purchases/Bills/BillForm/BillFormPage').then(
        (m) => ({ default: m.BillFormPage }),
      ),
    ),
    name: 'bill-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_bill'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.BILL,
  },
  {
    path: `/bills/new`,
    component: lazy(() =>
      import('@/containers/Purchases/Bills/BillForm/BillFormPage').then(
        (m) => ({ default: m.BillFormPage }),
      ),
    ),
    name: 'bill-new',
    breadcrumb: intl.get('new_bill'),
    hotkey: 'ctrl+shift+b',
    pageTitle: intl.get('new_bill'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.BILL,
  },
  {
    path: `/bills`,
    component: lazy(() =>
      import('@/containers/Purchases/Bills/BillsLanding/BillsList').then(
        (m) => ({ default: m.BillsList }),
      ),
    ),
    breadcrumb: intl.get('bills'),
    hotkey: 'shift+b',
    pageTitle: intl.get('bills'),
    defaultSearchResource: RESOURCES_TYPES.BILL,
  },
  //  Purchases Credit note.
  {
    path: `/vendor-credits/import`,
    component: lazy(() =>
      import('@/containers/Purchases/CreditNotes/VendorCreditsImport').then(
        (m) => ({ default: m.VendorCreditsImport }),
      ),
    ),
    name: 'vendor-credits-edit',
    breadcrumb: 'Vendor Credits Import',
    pageTitle: 'Vendor Credits Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.VENDOR_CREDIT,
  },
  {
    path: `/vendor-credits/:id/edit`,
    component: lazy(() =>
      import(
        '@/containers/Purchases/CreditNotes/CreditNoteForm/VendorCreditNoteFormPage'
      ).then((m) => ({ default: m.VendorCreditNoteFormPage })),
    ),
    name: 'vendor-credits-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('vendor_credits.label.edit_vendor_credit'),
    backLink: true,
    sidebarExpand: false,
    defaultSearchResource: RESOURCES_TYPES.VENDOR_CREDIT,
  },
  {
    path: '/vendor-credits/new/?from_bill_id=/:id',
    component: lazy(() =>
      import(
        '@/containers/Purchases/CreditNotes/CreditNoteForm/VendorCreditNoteFormPage'
      ).then((m) => ({ default: m.VendorCreditNoteFormPage })),
    ),
    name: 'vendor-credits-new',
    backLink: true,
    sidebarExpand: false,
    breadcrumb: intl.get('vendor_credits.label.new_vendor_credit'),
    pageTitle: intl.get('vendor_credits.label.new_vendor_credit'),
    defaultSearchResource: RESOURCES_TYPES.VENDOR_CREDIT,
  },
  {
    path: '/vendor-credits/new',
    component: lazy(() =>
      import(
        '@/containers/Purchases/CreditNotes/CreditNoteForm/VendorCreditNoteFormPage'
      ).then((m) => ({ default: m.VendorCreditNoteFormPage })),
    ),
    name: 'vendor-credits-new',
    backLink: true,
    sidebarExpand: false,
    breadcrumb: intl.get('vendor_credits.label.new_vendor_credit'),
    pageTitle: intl.get('vendor_credits.label.new_vendor_credit'),
    defaultSearchResource: RESOURCES_TYPES.VENDOR_CREDIT,
  },
  {
    path: '/vendor-credits',
    component: lazy(() =>
      import(
        '@/containers/Purchases/CreditNotes/CreditNotesLanding/VendorsCreditNotesList'
      ).then((m) => ({ default: m.VendorsCreditNotesList })),
    ),
    breadcrumb: intl.get('vendor_credits.lable_vendor_credit'),
    pageTitle: intl.get('vendor_credits.lable_vendor_credit'),
    defaultSearchResource: RESOURCES_TYPES.VENDOR_CREDIT,
  },

  // Payment modes.
  {
    path: `/payments-made/import`,
    component: lazy(() =>
      import('@/containers/Purchases/PaymentsMade/PaymentsMadeImport').then(
        (m) => ({ default: m.PaymentsMadeImport }),
      ),
    ),
    name: 'payment-made-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: 'Bills Payments Import',
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_MADE,
  },
  {
    path: `/payments-made/:id/edit`,
    component: lazy(() =>
      import(
        '@/containers/Purchases/PaymentsMade/PaymentForm/PaymentMadeFormPage'
      ).then((m) => ({ default: m.PaymentMadeFormPage })),
    ),
    name: 'payment-made-edit',
    breadcrumb: intl.get('edit'),
    pageTitle: intl.get('edit_payment_made'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_MADE,
  },
  {
    path: `/payments-made/new`,
    component: lazy(() =>
      import(
        '@/containers/Purchases/PaymentsMade/PaymentForm/PaymentMadeFormPage'
      ).then((m) => ({ default: m.PaymentMadeFormPage })),
    ),
    name: 'payment-made-new',
    breadcrumb: intl.get('new_payment_made'),
    pageTitle: intl.get('new_payment_made'),
    sidebarExpand: false,
    backLink: true,
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_MADE,
  },
  {
    path: `/payments-made`,
    component: lazy(() =>
      import(
        '@/containers/Purchases/PaymentsMade/PaymentsLanding/PaymentMadeList'
      ).then((m) => ({ default: m.PaymentMadeList })),
    ),
    breadcrumb: intl.get('payments_made'),
    pageTitle: intl.get('payments_made'),
    defaultSearchResource: RESOURCES_TYPES.PAYMENT_MADE,
  },
  // Cash flow
  {
    path: '/reconcile/:accountId/:reconciliationId',
    component: lazy(() =>
      import(
        '@/containers/Banking/Reconciliation/ReconcileTransactionsPage'
      ).then((m) => ({
        default: m.ReconcileTransactionsPage,
      })),
    ),
    breadcrumb: intl.get('banking.reconciliation.page_title'),
    pageTitle: intl.get('banking.reconciliation.page_title'),
    sidebarExpand: false,
  },
  {
    path: '/reconcile',
    component: lazy(() =>
      import('@/containers/Banking/Reconciliation/ReconcilePage').then((m) => ({
        default: m.ReconcilePage,
      })),
    ),
    breadcrumb: intl.get('banking.reconciliation.page_title'),
    pageTitle: intl.get('banking.reconciliation.page_title'),
  },
  {
    path: `/bank-accounts/:accountId/reconciliations/:reconciliationId`,
    component: lazy(() =>
      import(
        '@/containers/Banking/Reconciliation/ReconciliationDetailPage'
      ).then((m) => ({
        default: m.ReconciliationDetailPage,
      })),
    ),
    sidebarExpand: false,
    pageTitle: intl.get('banking.reconciliation.detail_title'),
  },
  {
    path: `/bank-accounts/:accountId/reconciliations`,
    component: lazy(() =>
      import(
        '@/containers/Banking/Reconciliation/ReconciliationsListPage'
      ).then((m) => ({
        default: m.ReconciliationsListPage,
      })),
    ),
    sidebarExpand: false,
    pageTitle: intl.get('banking.reconciliation.title'),
  },
  {
    path: `/bank-accounts/:id/transactions`,
    component: lazy(() =>
      import(
        '@/containers/CashFlow/AccountTransactions/AccountTransactionsList'
      ).then((m) => ({ default: m.AccountTransactionsList })),
    ),
    sidebarExpand: false,
    backLink: true,
    pageTitle: intl.get('banking.label_account_transactions'),
    defaultSearchResource: RESOURCES_TYPES.ACCOUNT,
  },
  {
    path: '/bank-accounts/:id/statement-imports/:importId?',
    component: lazy(
      /** Open previously saved statement links in the bank feed drawer. */
      () =>
        import(
          '@/containers/Banking/BankStatementOCRImport/BankStatementOCRImport'
        ).then(
          /** Adapt the named redirect for React.lazy. */
          (module) => ({ default: module.StatementImportRedirect }),
        ),
    ),
    sidebarExpand: false,
    backLink: true,
    pageTitle: intl.get('banking.label_account_transactions'),
    defaultSearchResource: RESOURCES_TYPES.ACCOUNT,
  },
  {
    path: `/bank-accounts/:id/import`,
    component: lazy(() =>
      import(
        '@/containers/CashFlow/ImportIUncategorizedTransactions/ImportUncategorizedTransactionsPage'
      ).then((m) => ({ default: m.ImportUncategorizedTransactions })),
    ),
    backLink: true,
    sidebarExpand: false,
    pageTitle: 'Bank Transactions Import',
    defaultSearchResource: RESOURCES_TYPES.ACCOUNT,
  },
  {
    path: `/bank-accounts`,
    component: lazy(() =>
      import(
        '@/containers/CashFlow/CashFlowAccounts/CashFlowAccountsList'
      ).then((m) => ({ default: m.CashFlowAccountsList })),
    ),
    pageTitle: intl.get('siebar.banking.bank_accounts'),
    defaultSearchResource: RESOURCES_TYPES.ACCOUNT,
  },
  {
    path: `/transactions-locking`,
    component: lazy(() =>
      import('@/containers/TransactionsLocking/TransactionsLockingPage').then(
        (m) => ({ default: m.TransactionsLockingPage }),
      ),
    ),
    pageTitle: intl.get('sidebar.transactions_locaking'),
  },
  {
    path: '/tax-rates/import',
    component: lazy(() =>
      import('@/containers/TaxRates/containers/TaxRatesImport').then((m) => ({
        default: m.TaxRatesImport,
      })),
    ),
    pageTitle: 'Tax Rates',
    feature: Features.SalesTax,
  },
  {
    path: '/tax-rates',
    component: lazy(() =>
      import('@/containers/TaxRates/pages/TaxRatesLanding').then((m) => ({
        default: m.TaxRatesLanding,
      })),
    ),
    pageTitle: 'Tax Rates',
    feature: Features.SalesTax,
  },
  // Bank Rules
  {
    path: '/bank-rules',
    component: lazy(() =>
      import('@/containers/Banking/Rules/RulesList/RulesLandingPage').then(
        (m) => ({ default: m.RulesLandingPage }),
      ),
    ),
    pageTitle: 'Bank Rules',
    breadcrumb: 'Bank Rules',
  },
  // AI Assistant
  {
    path: '/ai',
    component: lazy(() =>
      import('@/containers/AiAssistant/AiAssistantPage').then((m) => ({
        default: m.AiAssistantPage,
      })),
    ),
    breadcrumb: intl.get('ai_assistant.title'),
    pageTitle: intl.get('ai_assistant.title'),
  },
  // Homepage
  {
    path: `/`,
    component: lazy(() =>
      import('@/containers/Homepage/Homepage').then((m) => ({
        default: m.Homepage,
      })),
    ),
    breadcrumb: intl.get('homepage'),
  },
];

export const getDashboardRoutes = () => {
  if (!cachedDashboardRoutes) {
    cachedDashboardRoutes = buildDashboardRoutes();
  }
  return cachedDashboardRoutes;
};
