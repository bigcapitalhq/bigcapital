import { chain, mapKeys } from 'lodash';

const getTransactionsLockingSettingsSchema = (modules: string[]) => {
  const moduleSchema = {
    active: { type: 'boolean' },
    lock_to_date: { type: 'date' },
    unlock_from_date: { type: 'date' },
    unlock_to_date: { type: 'date' },
    lock_reason: { type: 'string' },
    unlock_reason: { type: 'string' },
  };
  return chain(modules)
    .map((module: string) => {
      return mapKeys(moduleSchema, (value, key: string) => `${module}.${key}`);
    })
    .flattenDeep()
    .reduce((result, value) => {
      return {
        ...result,
        ...value,
      };
    }, {})
    .value();
};

export const SettingsOptions = {
  organization: {
    name: {
      type: 'string',
    },
    base_currency: {
      type: 'string',
    },
    industry: {
      type: 'string',
    },
    location: {
      type: 'string',
    },
    fiscal_year: {
      type: 'string',
    },
    financial_date_start: {
      type: 'string',
    },
    language: {
      type: 'string',
    },
    time_zone: {
      type: 'string',
    },
    date_format: {
      type: 'string',
    },
    accounting_basis: {
      type: 'string',
    },
  },
  homepage: {
    primary_bank_account_id: {
      type: 'number',
    },
    secondary_bank_account_id: {
      type: 'number',
    },
  },
  manual_journals: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    table_size: {
      type: 'string',
    },
  },
  bill_payments: {
    withdrawal_account: {
      type: 'number',
    },
    table_size: {
      type: 'string',
    },
  },
  bills: {
    table_size: {
      type: 'string',
    },
  },
  budgets: {
    table_size: {
      type: 'string',
    },
  },
  sales_estimates: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    customer_notes: {
      type: 'string',
    },
    terms_conditions: {
      type: 'string',
    },
    table_size: {
      type: 'string',
    },
  },
  sales_receipts: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    preferred_deposit_account: {
      type: 'number',
    },
    receipt_message: {
      type: 'string',
    },
    terms_conditions: {
      type: 'string',
    },
    table_size: {
      type: 'string',
    },
  },
  sales_invoices: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    customer_notes: {
      type: 'string',
    },
    terms_conditions: {
      type: 'string',
    },
    table_size: {
      type: 'string',
    },
  },
  payment_receives: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    preferred_deposit_account: {
      type: 'number',
    },
    preferred_advance_deposit: {
      type: 'number',
    },
    table_size: {
      type: 'string',
    },
  },
  items: {
    preferred_sell_account: {
      type: 'number',
    },
    preferred_cost_account: {
      type: 'number',
    },
    preferred_inventory_account: {
      type: 'number',
    },
    reorder_point_notifications: {
      type: 'boolean',
    },
    reorder_point_notification_email: {
      type: 'string',
    },
    prevent_stock_from_going_below_zero: {
      type: 'boolean',
    },
    item_images_enabled: {
      type: 'boolean',
    },
    table_size: {
      type: 'string',
    },
  },
  item_categories: {
    table_size: {
      type: 'string',
    },
  },
  expenses: {
    preferred_payment_account: {
      type: 'number',
    },
    table_size: {
      type: 'string',
    },
  },
  inventory: {
    cost_compute_running: {
      type: 'boolean',
    },
  },
  accounts: {
    account_code_required: {
      type: 'boolean',
    },
    account_code_unique: {
      type: 'boolean',
    },
    table_size: {
      type: 'string',
    },
  },
  cashflow: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
  },
  cashflow_transactions: {
    table_size: {
      type: 'string',
    },
  },
  customers: {
    table_size: {
      type: 'string',
    },
  },
  vendors: {
    table_size: {
      type: 'string',
    },
  },
  credit_note: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    customer_notes: {
      type: 'string',
    },
    terms_conditions: {
      type: 'string',
    },
    table_size: {
      type: 'string',
    },
  },
  vendor_credit: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    table_size: {
      type: 'string',
    },
  },
  warehouse_transfers: {
    next_number: {
      type: 'string',
    },
    number_prefix: {
      type: 'string',
    },
    auto_increment: {
      type: 'boolean',
    },
    table_size: {
      type: 'string',
    },
  },
  'sms-integration': {
    twilio_account_sid: {
      type: 'string',
    },
    twilio_auth_token: {
      type: 'string',
    },
    twilio_from_number: {
      type: 'string',
    },
  },
  'sms-notification': {
    'sms-notification-enable.sale-invoice-details': {
      type: 'boolean',
    },
    'sms-notification-enable.sale-invoice-reminder': {
      type: 'boolean',
    },
    'sms-notification-enable.sale-estimate-details': {
      type: 'boolean',
    },
    'sms-notification-enable.sale-receipt-details': {
      type: 'boolean',
    },
    'sms-notification-enable.payment-receive-details': {
      type: 'boolean',
    },
    'sms-notification-enable.customer-balance': {
      type: 'boolean',
    },
    'sms-message.sale-invoice-details': {
      type: 'string',
    },
    'sms-message.sale-invoice-reminder': {
      type: 'string',
    },
    'sms-message.sale-estimate-details': {
      type: 'string',
    },
    'sms-message.sale-receipt-details': {
      type: 'string',
    },
    'sms-message.payment-receive-details': {
      type: 'string',
    },
    'sms-message.customer-balance': {
      type: 'string',
    },
  },
  'transactions-locking': {
    'locking-type': {
      type: 'string',
    },
    ...getTransactionsLockingSettingsSchema([
      'all',
      'sales',
      'purchases',
      'financial',
    ]),
  },
  features: {
    bank_categorization_suggestions: {
      type: 'boolean',
    },
    warehouses: {
      type: 'boolean',
    },
    branches: {
      type: 'boolean',
    },
    landed_cost: {
      type: 'boolean',
    },
    sms_notifications: {
      type: 'boolean',
    },
    sales_tax: {
      type: 'boolean',
    },
    tracking_categories: {
      type: 'boolean',
    },
    recurring_journals: {
      type: 'boolean',
    },
    batch_tracking: {
      type: 'boolean',
    },
    budgeting: {
      type: 'boolean',
    },
    audit_logs: {
      type: 'boolean',
    },
    manual_journal_templates: {
      type: 'boolean',
    },
    workspaces: {
      type: 'boolean',
    },
    woocommerce: {
      type: 'boolean',
    },
  },
};
