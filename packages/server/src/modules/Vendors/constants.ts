export const DEFAULT_VIEW_COLUMNS = [];

export const VendorDefaultViews = [
  {
    name: 'Overdue',
    slug: 'overdue',
    rolesLogicExpression: '1',
    roles: [
      { index: 1, fieldKey: 'status', comparator: 'equals', value: 'overdue' },
    ],
    columns: DEFAULT_VIEW_COLUMNS,
  },
  {
    name: 'Unpaid',
    slug: 'unpaid',
    rolesLogicExpression: '1',
    roles: [
      { index: 1, fieldKey: 'status', comparator: 'equals', value: 'unpaid' },
    ],
    columns: DEFAULT_VIEW_COLUMNS,
  },
];

export const ERRORS = {
  VENDOR_HAS_TRANSACTIONS: 'VENDOR_HAS_TRANSACTIONS',
  VENDOR_ALREADY_ACTIVE: 'VENDOR_ALREADY_ACTIVE',
  VENDOR_CANNOT_CHANGE_CURRENCY: 'VENDOR_CANNOT_CHANGE_CURRENCY',
};
