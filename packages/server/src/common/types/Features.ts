export enum Features {
  WAREHOUSES = 'warehouses',
  BRANCHES = 'branches',
  BankSyncing = 'BankSyncing',
  LANDED_COST = 'landed_cost',
  SMS_NOTIFICATIONS = 'sms_notifications',
  SALES_TAX = 'sales_tax',
  TRACKING_CATEGORIES = 'tracking_categories',
  RECURRING_JOURNALS = 'recurring_journals',
  BATCH_TRACKING = 'batch_tracking',
  BUDGETING = 'budgeting',
  AUDIT_LOGS = 'audit_logs',
  MANUAL_JOURNAL_TEMPLATES = 'manual_journal_templates',
  WORKSPACES = 'workspaces',
  WOOCOMMERCE = 'woocommerce',
  SHOPIFY = 'shopify',
  STRIPE_SALES_CHANNEL = 'stripe_sales_channel',
}

export interface IFeatureAllItem {
  name: string;
  isAccessible: boolean;
  isLocked: boolean;
  defaultAccessible: boolean;
}

export interface IFeatureConfiugration {
  name: string;
  defaultValue?: boolean;
  enterprise?: boolean;
}
