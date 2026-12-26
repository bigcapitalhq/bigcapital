import * as moment from 'moment';
import { I18nService } from 'nestjs-i18n';
import { ARAgingSummarySheet } from '../ARAgingSummary/ARAgingSummarySheet';
import { APAgingSummarySheet } from '../APAgingSummary/APAgingSummarySheet';
import { ARAgingSummaryTable } from '../ARAgingSummary/ARAgingSummaryTable';
import { APAgingSummaryTable } from '../APAgingSummary/APAgingSummaryTable';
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

const i18n = {
  t: (key: string) => key.split('.').pop(),
} as unknown as I18nService;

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

    it('defines inclusive day buckets of 1-30, 31-60 and 61 and over', () => {
      const sheet = new ARAgingSummarySheet(
        { ...baseQuery, customersIds: [] },
        buildRepository([]),
        baseMeta,
      );
      expect(
        sheet.agingPeriods.map((period) => [period.beforeDays, period.toDays]),
      ).toEqual([
        [1, 30],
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

  describe.each([
    {
      name: 'A/R',
      build: (query: typeof baseQuery, overdueDays: number[]) => {
        const sheet = new ARAgingSummarySheet(
          { ...query, customersIds: [] },
          {
            customers: [{ id: 1, displayName: 'Customer A' }],
            overdueInvoicesByContactId: {
              1: overdueDays.map((days) =>
                saleInvoice({
                  balance: 100,
                  exchangeRate: 1,
                  dueDate: daysBeforeReport(days),
                }),
              ),
            },
            currentInvoicesByContactId: {},
          } as unknown as ARAgingSummaryRepository,
          baseMeta,
        );
        const data = sheet.reportData();
        const table = new ARAgingSummaryTable(data, query, i18n);
        return { periods: sheet.agingPeriods, total: data.total, table };
      },
    },
    {
      name: 'A/P',
      build: (query: typeof baseQuery, overdueDays: number[]) => {
        const sheet = new APAgingSummarySheet(
          { ...query, vendorsIds: [] },
          {
            vendors: [{ id: 1, displayName: 'Vendor A' }],
            overdueBillsByVendorId: {
              1: overdueDays.map((days) =>
                bill({
                  amount: 100,
                  exchangeRate: 1,
                  dueDate: daysBeforeReport(days),
                }),
              ),
            },
            dueBillsByVendorId: {},
          } as unknown as APAgingSummaryRepository,
          baseMeta,
        );
        const data = sheet.reportData();
        const table = new APAgingSummaryTable(data, query, i18n);
        return { periods: sheet.agingPeriods, total: data.total, table };
      },
    },
  ])('$name aging period labels and dates', ({ build }) => {
    it.each([
      {
        agingDaysBefore: 30,
        agingPeriods: 3,
        labels: ['1 - 30', '31 - 60', '61 - and_over'],
        dates: [
          ['2025-12-31', '2025-12-02'],
          ['2025-12-01', '2025-11-02'],
          ['2025-11-01', null],
        ],
      },
      {
        agingDaysBefore: 7,
        agingPeriods: 2,
        labels: ['1 - 7', '8 - and_over'],
        dates: [
          ['2025-12-31', '2025-12-25'],
          ['2025-12-24', null],
        ],
      },
      {
        agingDaysBefore: 1,
        agingPeriods: 3,
        labels: ['1 - 1', '2 - 2', '3 - and_over'],
        dates: [
          ['2025-12-31', '2025-12-31'],
          ['2025-12-30', '2025-12-30'],
          ['2025-12-29', null],
        ],
      },
      {
        agingDaysBefore: 30,
        agingPeriods: 1,
        labels: ['1 - and_over'],
        dates: [['2025-12-31', null]],
      },
    ])(
      'starts $agingPeriods periods of $agingDaysBefore days on the first overdue day',
      ({ agingDaysBefore, agingPeriods, labels, dates }) => {
        const { periods, table } = build(
          { ...baseQuery, agingDaysBefore, agingPeriods },
          [],
        );
        const columnLabels = table.tableColumns().map((column) => column.label);

        expect(columnLabels.slice(2, -1)).toEqual(labels);
        expect(
          periods.map(({ fromPeriod, toPeriod }) => [fromPeriod, toPeriod]),
        ).toEqual(dates);
      },
    );

    it('dates each period by the due dates of the documents it contains', () => {
      const boundaryDays = [1, 7, 8, 14, 15];
      const query = { ...baseQuery, agingDaysBefore: 7 };

      boundaryDays.forEach((overdueDays) => {
        const dueDate = daysBeforeReport(overdueDays);
        const { total } = build(query, [overdueDays]);
        const periodsByAmount = total.aging.filter(
          (period) => period.total.amount !== 0,
        );
        const periodsByDate = total.aging.filter(
          ({ fromPeriod, toPeriod }) =>
            dueDate <= fromPeriod && (!toPeriod || dueDate >= toPeriod),
        );

        expect(periodsByAmount).toHaveLength(1);
        expect(periodsByDate).toEqual(periodsByAmount);
      });
    });

    it('counts every document once across the period boundaries', () => {
      const { total } = build(baseQuery, [1, 30, 31, 60, 61]);

      expect(total.aging.map((period) => period.total.amount)).toEqual([
        200, 200, 100,
      ]);
      expect(total.total.amount).toBe(500);
    });

    it('keeps a document the query treats as overdue on its due date', () => {
      // `as_date` with a time of day is later than a due date on the same day.
      const { total } = build(baseQuery, [0]);

      expect(total.aging.map((period) => period.total.amount)).toEqual([
        100, 0, 0,
      ]);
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
});
