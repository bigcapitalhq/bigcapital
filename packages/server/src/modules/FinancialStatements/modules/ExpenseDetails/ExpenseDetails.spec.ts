import { Test, type TestingModule } from '@nestjs/testing';
import {
  AcceptLanguageResolver,
  I18nContext,
  I18nModule,
  I18nService,
} from 'nestjs-i18n';
import { join } from 'path';
import * as xlsx from 'xlsx';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { AccountingBasisService } from '../../common/AccountingBasisService';
import { FinancialSheetMeta } from '../../common/FinancialSheetMeta';
import { TableSheetPdf } from '../../common/TableSheetPdf';
import { ExpenseDetailsService } from './ExpenseDetails.service';
import { ExpenseDetailsRepository } from './ExpenseDetailsRepository';
import { ExpenseDetailsTableInjectable } from './ExpenseDetailsTableInjectable';
import { ExpenseDetailsCsvInjectable } from './ExpenseDetailsCsvInjectable';
import { ExpenseDetailsXlsxInjectable } from './ExpenseDetailsXlsxInjectable';
import { ExpenseDetailsPdfInjectable } from './ExpenseDetailsPdfInjectable';

describe('Expense Details', () => {
  let module: TestingModule;
  const getEntries = jest.fn();
  const convertToPdf = jest.fn().mockResolvedValue(Buffer.from('PDF'));
  const credit = {
    id: 12,
    referenceId: 35,
    referenceType: 'VendorCredit',
    transactionType: 'VendorCredit',
    transactionNumber: 'VC-35',
    referenceNumber: '=1+1',
    category: 'Rent & Utilities',
    paidThrough: null,
    date: '2026-04-02',
    debit: 0,
    credit: 18.25,
  };

  beforeAll(async () => {
    module = await Test.createTestingModule({
      imports: [
        I18nModule.forRoot({
          fallbackLanguage: 'en',
          loaderOptions: { path: join(__dirname, '../../../../i18n') },
          resolvers: [AcceptLanguageResolver],
        }),
      ],
      providers: [
        ExpenseDetailsService,
        ExpenseDetailsTableInjectable,
        ExpenseDetailsCsvInjectable,
        ExpenseDetailsXlsxInjectable,
        ExpenseDetailsPdfInjectable,
        {
          provide: ExpenseDetailsRepository,
          useValue: {
            getEntries,
            getTransactionTypes: async () => ['VendorCredit', 'Expense'],
          },
        },
        {
          provide: AccountingBasisService,
          useValue: { getOrganizationBasis: async () => AccountingBasis.Cash },
        },
        {
          provide: FinancialSheetMeta,
          useValue: {
            meta: async () => ({
              organizationName: 'Example',
              dateFormat: 'DD MMM YYYY',
              baseCurrency: 'USD',
            }),
          },
        },
        { provide: TableSheetPdf, useValue: { convertToPdf } },
      ],
    }).compile();
    await module.init();
  });

  afterAll(async () => module.close());

  beforeEach(() => {
    getEntries.mockResolvedValue([credit]);
  });

  it('uses the organization basis, subtracts credits and preserves source links', async () => {
    const query = { toDate: '2026-04-30', transactionType: 'VendorCredit' };
    const result = await module.get(ExpenseDetailsTableInjectable).table(query);
    expect(getEntries).toHaveBeenCalledWith({
      ...query,
      basis: AccountingBasis.Cash,
    });
    expect(result.meta.formattedDateRange).toBe('To 30 Apr 2026');
    const [row] = result.table.rows;
    expect(row.meta).toEqual({
      referenceType: 'VendorCredit',
      referenceId: 35,
    });
    expect(row.cells.map(({ value }) => value)).toEqual([
      '02 Apr 2026',
      'Vendor Credit',
      'VC-35',
      '=1+1',
      'Rent & Utilities',
      '',
      '-$18.25',
    ]);
  });

  it('ends with the signed total and no transaction link', async () => {
    getEntries.mockResolvedValueOnce([
      { ...credit, id: 11, debit: 100, credit: 0 },
      credit,
    ]);
    const { table } = await module.get(ExpenseDetailsTableInjectable).table({});
    expect(table.rows.map(({ id }) => id)).toEqual([
      'entry-11',
      'entry-12',
      'total',
    ]);
    const total = table.rows[2];
    expect(total.rowTypes).toEqual(['TOTAL']);
    expect(total.meta).toBeUndefined();
    expect(total.cells.map(({ value }) => value)).toEqual([
      'Total',
      '',
      '',
      '',
      '',
      '',
      '$81.75',
    ]);
  });

  it('sums ledger amounts before rounding to currency precision', async () => {
    getEntries.mockResolvedValueOnce([
      { ...credit, id: 11, debit: 0.004, credit: 0 },
      { ...credit, id: 12, debit: 0.004, credit: 0 },
    ]);
    const { table } = await module.get(ExpenseDetailsTableInjectable).table({});
    expect(table.rows[2].cells[6].value).toBe('$0.01');
  });

  it('keeps the headers and available types for an empty date range', async () => {
    getEntries.mockResolvedValueOnce([]);
    const result = await module
      .get(ExpenseDetailsTableInjectable)
      .table({ fromDate: '2027-01-01' });
    expect(result.table.rows).toEqual([]);
    expect(result.table.columns).toHaveLength(7);
    expect(result.transactionTypes.map(({ value }) => value)).toEqual([
      'Expense',
      'VendorCredit',
    ]);
  });

  it('escapes formula-like references and preserves signed totals in CSV', async () => {
    const csv = await module.get(ExpenseDetailsCsvInjectable).csv({});
    expect(csv).toContain("'=1+1");
    expect(csv.trimEnd().split('\n').pop()).toBe('Total,,,,,,-$18.25');
  });

  it('keeps references literal and includes the final total in XLSX', async () => {
    const buffer = await module.get(ExpenseDetailsXlsxInjectable).xlsx({});
    const book = xlsx.read(buffer, { type: 'buffer' });
    expect(book.Sheets['Expense Details'].D2).toMatchObject({
      t: 's',
      v: '=1+1',
    });
    expect(book.Sheets['Expense Details'].A3.v).toBe('Total');
    expect(book.Sheets['Expense Details'].G3.v).toBe('-$18.25');
  });

  it('escapes PDF cells and localizes the report and total labels', async () => {
    const exporter = module.get(ExpenseDetailsPdfInjectable);
    const i18n: I18nService = module.get(I18nService);
    const context = new I18nContext('ar', i18n);
    await I18nContext.createAsync(context, () => exporter.pdf({}));
    const [table, , title, range] = convertToPdf.mock.lastCall;
    expect(title).toBe('تفاصيل المصروفات');
    expect(range).toBe('جميع التواريخ');
    expect(table.rows[0].cells[4].value).toBe('Rent &amp; Utilities');
    expect(table.rows[1].cells[0].value).toBe('الإجمالي');
    expect(table.rows[1].cells[6].value).toBe('-$18.25');
  });
});
