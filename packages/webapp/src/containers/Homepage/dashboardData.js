export const dashboardPeriod = {
  start: '2026-12-01',
  end: '2026-12-01',
  comparison: 'Previous period',
  lastUpdated: 'Updated 5 minutes ago',
};

export const bankAccounts = [
  {
    name: 'Business Bank Account',
    number: '090-82323-003241',
    isConnected: true,
    statementDate: 'Dec 2',
    statementBalance: 13955.32,
    bookBalance: 13955.32,
    difference: 13955.32,
    unreconciledCount: 27,
  },
  {
    name: 'Saving Bank Account',
    number: '090-82323-003241',
    isConnected: false,
    statementDate: 'Dec 2',
    statementBalance: 13955.32,
    bookBalance: 13955.32,
    difference: 13955.32,
    unreconciledCount: 27,
  },
];

export const cashFlow = {
  asOf: 'As Aug, 02, 2026',
  history: [
    ['2026-03-01', 2500],
    ['2026-03-20', 3500],
    ['2026-03-30', 2900],
    ['2026-04-09', 5000],
    ['2026-04-18', 4500],
    ['2026-04-28', 6250],
    ['2026-05-07', 5750],
    ['2026-05-17', 7500],
    ['2026-05-26', 6650],
    ['2026-06-05', 8500],
    ['2026-06-14', 8000],
    ['2026-06-24', 9800],
    ['2026-07-03', 9300],
    ['2026-07-13', 11500],
    ['2026-07-22', 10900],
    ['2026-08-01', 9800],
  ].map(([date, balance]) => ({ date: Date.parse(date), balance })),
  balances: [
    { label: 'Cash as on 01 Jan 26', amount: 13955.32 },
    { label: 'Cash In', amount: 13955.32 },
    { label: 'Cash Out', amount: 13955.32 },
    { label: 'Difference', amount: 13955.32 },
  ],
};

const netProfitHistory = [
  ['2026-03-01', -156],
  ['2026-04-01', -127],
  ['2026-05-01', -75],
  ['2026-06-01', -31],
  ['2026-07-01', 0],
  ['2026-08-01', 123],
].map(([date, amount]) => ({ date: Date.parse(date), amount }));

export const netProfit = {
  history: netProfitHistory,
  previous: netProfitHistory.at(-2).amount,
  current: netProfitHistory.at(-1).amount,
};

const agingBuckets = [
  { label: 'Not yet due', amount: 16400, isOverdue: false },
  { label: '1–30 days', amount: 4800, isOverdue: true },
  { label: '31–60 days', amount: 2400, isOverdue: true },
  { label: '61+ days', amount: 1200, isOverdue: true },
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
  agingTitle: 'Invoices owed to you',
  agingReport: '/financial-reports/receivable-aging-summary',
  summaryTitle: 'Total Receivables',
  summaryDescription: 'Total unpaid invoices',
  transactions: { label: 'View invoices', to: '/invoices' },
};

export const payables = {
  ...outstandingBalance,
  agingTitle: 'Bills you owe',
  agingReport: '/financial-reports/payable-aging-summary',
  summaryTitle: 'Total Payable',
  summaryDescription: 'Total unpaid bills',
  transactions: { label: 'View bills', to: '/bills' },
};

export const taskGroups = [
  {
    title: 'Banking',
    tasks: [
      {
        action: 'Reconcile',
        count: 27,
        subject: 'items',
        account: {
          name: 'Business Bank Account',
          number: '090-8007-006543',
        },
        to: '/reconcile',
      },
    ],
  },
  {
    title: 'Sales',
    tasks: [
      {
        action: 'Chase',
        count: 5,
        subject: 'overdue invoices',
        to: '/invoices',
        isOverdue: true,
        actionLabel: 'Review',
      },
    ],
  },
  {
    title: 'Purchases',
    tasks: [
      {
        action: 'Pay',
        count: 5,
        subject: 'overdue bills',
        to: '/bills',
        isOverdue: true,
      },
      { action: 'Pay', count: 2, subject: 'expenses', to: '/expenses' },
    ],
  },
];
