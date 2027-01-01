import * as moment from 'moment';
import { ARAgingSummarySheet } from '../ARAgingSummary/ARAgingSummarySheet';
import { APAgingSummarySheet } from '../APAgingSummary/APAgingSummarySheet';
import { ARAgingSummaryRepository } from '../ARAgingSummary/ARAgingSummaryRepository';
import { APAgingSummaryRepository } from '../APAgingSummary/APAgingSummaryRepository';
import { SaleInvoice } from '@/modules/SaleInvoices/models/SaleInvoice';
import { Bill } from '@/modules/Bills/models/Bill';

const numberFormat = {
  precision: 2,
  divideOn1000: false,
  showZero: false,
  showInRed: false,
  formatMoney: 'always',
  negativeFormat: 'mines',
} as const;

const baseQuery = {
  asDate: '2026-01-01',
  agingDaysBefore: 30,
  agingPeriods: 3,
  numberFormat,
  branchesIds: [],
  noneZero: false,
};

const baseMeta = {
  baseCurrency: 'USD',
  dateFormat: 'YYYY MMM DD',
};

const daysBeforeReport = (days: number) =>
  moment(baseQuery.asDate).subtract(days, 'days').format('YYYY-MM-DD');

const saleInvoice = (data: Record<string, any>) =>
  SaleInvoice.fromJson({
    paymentAmount: 0,
    writtenoffAmount: 0,
    creditedAmount: 0,
    discount: 0,
    ...data,
  });

const bill = (data: Record<string, any>) =>
  Bill.fromJson({
    paymentAmount: 0,
    creditedAmount: 0,
    discount: 0,
    ...data,
  });

describe('AgingSummary', () => {
  describe('A/R aging summary', () => {
    const repository = {
      customers: [
        { id: 1, displayName: 'Customer A' },
        { id: 2, displayName: 'Customer B' },
      ],
      overdueInvoicesByContactId: {
        1: [
          saleInvoice({
            balance: 100,
            exchangeRate: 1.5,
            dueDate: daysBeforeReport(10),
          }),
        ],
        2: [
          saleInvoice({
            balance: 70,
            exchangeRate: 1,
            dueDate: daysBeforeReport(5),
          }),
        ],
      },
      currentInvoicesByContactId: {
        1: [
          saleInvoice({ balance: 40, exchangeRate: 1.5 }),
          saleInvoice({ balance: 25, exchangeRate: null }),
        ],
      },
    } as unknown as ARAgingSummaryRepository;

    const report = () =>
      new ARAgingSummarySheet(
        { ...baseQuery, customersIds: [] },
        repository,
        baseMeta,
      ).reportData();

    it('converts the foreign currency due amounts into the base currency', () => {
      const { customers } = report();
      const customerA = customers.find(
        (customer) => customer.customerName === 'Customer A',
      );

      expect(customerA.current.amount).toBe(85);
      expect(customerA.aging[0].total.amount).toBe(150);
      expect(customerA.total.amount).toBe(235);
      expect(customerA.current.currencyCode).toBe('USD');
    });

    it('keeps the base currency due amounts unchanged', () => {
      const { customers } = report();
      const customerB = customers.find(
        (customer) => customer.customerName === 'Customer B',
      );

      expect(customerB.aging[0].total.amount).toBe(70);
      expect(customerB.total.amount).toBe(70);
    });

    it('computes the report total in the base currency', () => {
      const { total } = report();

      expect(total.current.amount).toBe(85);
      expect(total.aging[0].total.amount).toBe(220);
      expect(total.total.amount).toBe(305);
      expect(total.total.currencyCode).toBe('USD');
    });
  });

  describe('aging period boundaries', () => {
    beforeAll(() => {
      jest.useFakeTimers({ now: new Date('2026-06-15T12:00:00') });
    });

    afterAll(() => {
      jest.useRealTimers();
    });

    const invoiceAt = (overdueDays: number, balance = 100) =>
      saleInvoice({
        balance,
        exchangeRate: 1,
        dueDate: daysBeforeReport(overdueDays),
      });

    const buildRepository = (invoices: ReturnType<typeof saleInvoice>[]) =>
      ({
        customers: [{ id: 1, displayName: 'Customer A' }],
        overdueInvoicesByContactId: { 1: invoices },
        currentInvoicesByContactId: {},
      }) as unknown as ARAgingSummaryRepository;

    const reportFor = (
      invoices: ReturnType<typeof saleInvoice>[],
      asDate = baseQuery.asDate,
    ) =>
      new ARAgingSummarySheet(
        { ...baseQuery, asDate, customersIds: [] },
        buildRepository(invoices),
        baseMeta,
      ).reportData();

    it('moves the same invoice between buckets as the report date changes', () => {
      const invoice = saleInvoice({
        balance: 100,
        exchangeRate: 1,
        dueDate: new Date('2026-05-01T12:00:00'),
      });

      const day30 = reportFor([invoice], '2026-05-31');
      const day31 = reportFor([invoice], '2026-06-01');

      expect(day30.total.aging.map((period) => period.total.amount)).toEqual([
        100, 0, 0,
      ]);
      expect(day31.total.aging.map((period) => period.total.amount)).toEqual([
        0, 100, 0,
      ]);
    });

    it('defines inclusive day buckets of 0-30, 31-60 and 61 and over', () => {
      const sheet = new ARAgingSummarySheet(
        { ...baseQuery, customersIds: [] },
        buildRepository([]),
        baseMeta,
      );
      expect(
        sheet.agingPeriods.map((period) => [period.beforeDays, period.toDays]),
      ).toEqual([
        [0, 30],
        [31, 60],
        [61, null],
      ]);
    });

    it.each([1, 4, 12])(
      'leaves only the last of %i buckets open-ended',
      (agingPeriods) => {
        const sheet = new ARAgingSummarySheet(
          { ...baseQuery, agingPeriods, customersIds: [] },
          buildRepository([]),
          baseMeta,
        );
        const toDays = sheet.agingPeriods.map((period) => period.toDays);

        expect(toDays).toHaveLength(agingPeriods);
        expect(toDays.indexOf(null)).toBe(agingPeriods - 1);
      },
    );

    it('assigns an invoice exactly 30 days overdue to the first bucket', () => {
      const { customers, total } = reportFor([invoiceAt(30)]);

      expect(customers[0].aging[0].total.amount).toBe(100);
      expect(customers[0].aging[1].total.amount).toBe(0);
      expect(customers[0].aging[2].total.amount).toBe(0);
      expect(customers[0].total.amount).toBe(100);
      expect(total.total.amount).toBe(100);
    });

    it('assigns an invoice exactly 31 days overdue to the second bucket', () => {
      const { customers } = reportFor([invoiceAt(31)]);

      expect(customers[0].aging[0].total.amount).toBe(0);
      expect(customers[0].aging[1].total.amount).toBe(100);
    });

    it('assigns an invoice exactly 60 days overdue to the second bucket', () => {
      const { customers } = reportFor([invoiceAt(60)]);

      expect(customers[0].aging[1].total.amount).toBe(100);
      expect(customers[0].aging[2].total.amount).toBe(0);
    });

    it('assigns an invoice exactly 61 days overdue to the last bucket', () => {
      const { customers } = reportFor([invoiceAt(61)]);

      expect(customers[0].aging[2].total.amount).toBe(100);
    });

    it('assigns an invoice exactly 90 days overdue to the last bucket', () => {
      const { customers } = reportFor([invoiceAt(90)]);

      expect(customers[0].aging[2].total.amount).toBe(100);
    });

    it('keeps the customer and report totals equal to the sum of the buckets', () => {
      const { customers, total } = reportFor([
        invoiceAt(30),
        invoiceAt(60),
        invoiceAt(90),
      ]);
      const bucketsTotal = customers[0].aging.reduce(
        (acc, period) => acc + period.total.amount,
        0,
      );

      expect(bucketsTotal).toBe(300);
      expect(customers[0].total.amount).toBe(300);
      expect(total.aging.map((period) => period.total.amount)).toEqual([
        100, 100, 100,
      ]);
      expect(total.total.amount).toBe(300);
    });

    it('assigns A/P bills on the same inclusive boundaries', () => {
      const repository = {
        vendors: [{ id: 1, displayName: 'Vendor A' }],
        overdueBillsByVendorId: {
          1: [
            bill({
              amount: 100,
              exchangeRate: 1,
              dueDate: daysBeforeReport(60),
            }),
          ],
        },
        dueBillsByVendorId: {},
      } as unknown as APAgingSummaryRepository;
      const { vendors, total } = new APAgingSummarySheet(
        { ...baseQuery, vendorsIds: [] },
        repository,
        baseMeta,
      ).reportData();

      expect(vendors[0].aging[1].total.amount).toBe(100);
      expect(vendors[0].total.amount).toBe(100);
      expect(total.total.amount).toBe(100);
    });
  });

  describe('A/P aging summary', () => {
    const repository = {
      vendors: [{ id: 1, displayName: 'Vendor A' }],
      overdueBillsByVendorId: {
        1: [
          bill({
            amount: 200,
            exchangeRate: 0.8,
            dueDate: daysBeforeReport(45),
          }),
        ],
      },
      dueBillsByVendorId: {
        1: [bill({ amount: 50, exchangeRate: 0.8 })],
      },
    } as unknown as APAgingSummaryRepository;

    const report = () =>
      new APAgingSummarySheet(
        { ...baseQuery, vendorsIds: [] },
        repository,
        baseMeta,
      ).reportData();

    it('converts the foreign currency due amounts into the base currency', () => {
      const { vendors, total } = report();
      const vendorA = vendors.find(
        (vendor) => vendor.vendorName === 'Vendor A',
      );

      expect(vendorA.current.amount).toBe(40);
      expect(vendorA.aging[1].total.amount).toBe(160);
      expect(vendorA.total.amount).toBe(200);
      expect(total.total.amount).toBe(200);
      expect(total.total.currencyCode).toBe('USD');
    });
  });

  describe('noneZero filtering', () => {
    const arRepository = {
      customers: [
        { id: 1, displayName: 'Settled Float Residue' },
        { id: 2, displayName: 'Exact Zero' },
        { id: 3, displayName: 'One Cent Due' },
      ],
      overdueInvoicesByContactId: {
        1: [
          saleInvoice({
            balance: 0.8,
            discount: 0.1,
            discountType: 'amount',
            paymentAmount: 0.7,
            exchangeRate: 1,
            dueDate: daysBeforeReport(10),
          }),
        ],
        2: [
          saleInvoice({
            balance: 100,
            paymentAmount: 100,
            exchangeRate: 1,
            dueDate: daysBeforeReport(10),
          }),
        ],
        3: [
          saleInvoice({
            balance: 0.01,
            exchangeRate: 1,
            dueDate: daysBeforeReport(10),
          }),
        ],
      },
      currentInvoicesByContactId: {},
    } as unknown as ARAgingSummaryRepository;

    const apRepository = {
      vendors: [
        { id: 1, displayName: 'Settled Float Residue' },
        { id: 2, displayName: 'Exact Zero' },
        { id: 3, displayName: 'One Cent Due' },
      ],
      overdueBillsByVendorId: {
        1: [
          bill({
            amount: 0.8,
            discount: 0.1,
            discountType: 'amount',
            paymentAmount: 0.7,
            exchangeRate: 1,
            dueDate: daysBeforeReport(10),
          }),
        ],
        2: [
          bill({
            amount: 100,
            paymentAmount: 100,
            exchangeRate: 1,
            dueDate: daysBeforeReport(10),
          }),
        ],
        3: [
          bill({
            amount: 0.01,
            exchangeRate: 1,
            dueDate: daysBeforeReport(10),
          }),
        ],
      },
      dueBillsByVendorId: {},
    } as unknown as APAgingSummaryRepository;

    it.each([
      { noneZero: true, customersIds: [], expected: ['One Cent Due'] },
      { noneZero: true, customersIds: [1, 2, 3], expected: ['One Cent Due'] },
      {
        noneZero: false,
        customersIds: [],
        expected: ['Settled Float Residue', 'Exact Zero', 'One Cent Due'],
      },
      {
        noneZero: false,
        customersIds: [1, 2, 3],
        expected: ['Settled Float Residue', 'Exact Zero', 'One Cent Due'],
      },
    ])(
      'filters A/R contacts consistently (noneZero=$noneZero, ids=$customersIds)',
      ({ noneZero, customersIds, expected }) => {
        const { customers } = new ARAgingSummarySheet(
          { ...baseQuery, noneZero, customersIds },
          arRepository,
          baseMeta,
        ).reportData();

        expect(customers.map((customer) => customer.customerName)).toEqual(
          expected,
        );
      },
    );

    it.each([
      { noneZero: true, vendorsIds: [], expected: ['One Cent Due'] },
      { noneZero: true, vendorsIds: [1, 2, 3], expected: ['One Cent Due'] },
      {
        noneZero: false,
        vendorsIds: [],
        expected: ['Settled Float Residue', 'Exact Zero', 'One Cent Due'],
      },
      {
        noneZero: false,
        vendorsIds: [1, 2, 3],
        expected: ['Settled Float Residue', 'Exact Zero', 'One Cent Due'],
      },
    ])(
      'filters A/P contacts consistently (noneZero=$noneZero, ids=$vendorsIds)',
      ({ noneZero, vendorsIds, expected }) => {
        const { vendors } = new APAgingSummarySheet(
          { ...baseQuery, noneZero, vendorsIds },
          apRepository,
          baseMeta,
        ).reportData();

        expect(vendors.map((vendor) => vendor.vendorName)).toEqual(expected);
      },
    );

    it('preserves real fractional balances when display precision is 0', () => {
      const fractionalArRepo = {
        customers: [
          { id: 1, displayName: 'Settled Float Residue' },
          { id: 2, displayName: 'Forty Nine Cents Due' },
        ],
        overdueInvoicesByContactId: {
          1: [
            saleInvoice({
              balance: 0.8,
              discount: 0.1,
              discountType: 'amount',
              paymentAmount: 0.7,
              exchangeRate: 1,
              dueDate: daysBeforeReport(10),
            }),
          ],
          2: [
            saleInvoice({
              balance: 0.49,
              exchangeRate: 1,
              dueDate: daysBeforeReport(10),
            }),
          ],
        },
        currentInvoicesByContactId: {},
      } as unknown as ARAgingSummaryRepository;

      const { customers, total } = new ARAgingSummarySheet(
        {
          ...baseQuery,
          noneZero: true,
          customersIds: [],
          numberFormat: { ...numberFormat, precision: 0 },
        },
        fractionalArRepo,
        baseMeta,
      ).reportData();

      expect(customers.map((customer) => customer.customerName)).toEqual([
        'Forty Nine Cents Due',
      ]);
      expect(total.total.amount).toBe(0.49);
    });
  });
});
