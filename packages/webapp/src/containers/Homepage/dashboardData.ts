import type { DashboardNetProfitQuery } from '@bigcapital/sdk-ts';

export type DashboardComparison = NonNullable<
  DashboardNetProfitQuery['comparison']
>;

export const dashboardPeriod = {
  comparison: 'previous_period',
  lastUpdatedMinutes: 5,
} satisfies { comparison: DashboardComparison; lastUpdatedMinutes: number };

export const dashboardComparisonLabels = {
  previous_period: 'homepage.comparison.previous_period',
  previous_week: 'homepage.comparison.previous_week',
  previous_month: 'homepage.comparison.previous_month',
  previous_year: 'homepage.comparison.previous_year',
} satisfies Record<DashboardComparison, string>;

const agingBuckets = [
  { labelKey: 'homepage.balance.not_yet_due', amount: 16400, isOverdue: false },
  { labelKey: 'homepage.aging.days_1_to_30', amount: 4800, isOverdue: true },
  { labelKey: 'homepage.aging.days_31_to_60', amount: 2400, isOverdue: true },
  { labelKey: 'homepage.aging.days_61_plus', amount: 1200, isOverdue: true },
];

const [notYetDueBucket, ...overdueBuckets] = agingBuckets;
const notYetDue = notYetDueBucket.amount;
const overdue = overdueBuckets.reduce((sum, bucket) => sum + bucket.amount, 0);

const outstandingBalance = {
  buckets: agingBuckets,
  notYetDue,
  overdue,
  total: notYetDue + overdue,
};

export const receivables = {
  ...outstandingBalance,
  agingTitleKey: 'homepage.aging.invoices_owed',
  agingReport: '/financial-reports/receivable-aging-summary',
  summaryTitleKey: 'homepage.balance.total_receivables',
  summaryDescriptionKey: 'homepage.balance.unpaid_invoices',
  transactions: { labelKey: 'homepage.tasks.view_invoices', to: '/invoices' },
};

export const payables = {
  ...outstandingBalance,
  agingTitleKey: 'homepage.aging.bills_owed',
  agingReport: '/financial-reports/payable-aging-summary',
  summaryTitleKey: 'homepage.balance.total_payable',
  summaryDescriptionKey: 'homepage.balance.unpaid_bills',
  transactions: { labelKey: 'homepage.tasks.view_bills', to: '/bills' },
};

export const taskGroups = [
  {
    titleKey: 'banking',
    tasks: [
      {
        labelKey: 'homepage.tasks.reconcile_items',
        count: 27,
        account: {
          nameKey: 'homepage.tasks.business_bank_account',
          number: '090-8007-006543',
        },
        to: '/reconcile',
      },
    ],
  },
  {
    titleKey: 'sales',
    tasks: [
      {
        labelKey: 'homepage.tasks.chase_overdue_invoices',
        count: 5,
        to: '/invoices',
        isOverdue: true,
        actionLabelKey: 'homepage.tasks.review',
        reviewLabelKey: 'homepage.tasks.review_overdue_invoices',
      },
    ],
  },
  {
    titleKey: 'purchases',
    tasks: [
      {
        labelKey: 'homepage.tasks.pay_overdue_bills',
        count: 5,
        to: '/bills',
        isOverdue: true,
      },
      { labelKey: 'homepage.tasks.pay_expenses', count: 2, to: '/expenses' },
    ],
  },
];
