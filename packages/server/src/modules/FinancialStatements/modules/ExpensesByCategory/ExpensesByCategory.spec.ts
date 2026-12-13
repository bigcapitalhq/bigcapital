import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { validate } from 'class-validator';
import { AcceptLanguageResolver, I18nModule } from 'nestjs-i18n';
import { join } from 'path';
import * as xlsx from 'xlsx';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { AccountingBasisService } from '../../common/AccountingBasisService';
import { FinancialSheetMeta } from '../../common/FinancialSheetMeta';
import { TableSheetPdf } from '../../common/TableSheetPdf';
import { ExpensesByCategoryService } from './ExpensesByCategory.service';
import { ExpensesByCategoryExportInjectable } from './ExpensesByCategoryExportInjectable';
import { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';
import { ExpensesByCategoryRepository } from './ExpensesByCategoryRepository';
import { ExpensesByCategoryTableInjectable } from './ExpensesByCategoryTableInjectable';

describe('Expense Summary by Category', () => {
  const getCategoryTotals = jest.fn();
  const convertToPdf = jest.fn().mockResolvedValue(Buffer.from('PDF'));
  const query = { fromDate: '2026-05-01', toDate: '2026-05-31' };
  let module: TestingModule;
  let report: ExpensesByCategoryService;
  let table: ExpensesByCategoryTableInjectable;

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
        ExpensesByCategoryService,
        ExpensesByCategoryTableInjectable,
        ExpensesByCategoryExportInjectable,
        {
          provide: ExpensesByCategoryRepository,
          useValue: { getCategoryTotals },
        },
        { provide: TableSheetPdf, useValue: { convertToPdf } },
        {
          provide: AccountingBasisService,
          useValue: { getOrganizationBasis: async () => AccountingBasis.Cash },
        },
        {
          provide: FinancialSheetMeta,
          useValue: {
            meta: async () => ({
              organizationName: 'Example Co.',
              baseCurrency: 'EUR',
              dateFormat: 'DD MMM YYYY',
              isCostComputeRunning: false,
            }),
          },
        },
      ],
    }).compile();
    await module.init();
    report = module.get(ExpensesByCategoryService);
    table = module.get(ExpensesByCategoryTableInjectable);
  });

  afterAll(async () => module?.close());

  beforeEach(() => {
    getCategoryTotals.mockReset().mockResolvedValue([
      { id: 1, category: 'Meals', amount: '0.10' },
      { id: 2, category: 'Travel', amount: '0.20' },
    ]);
  });

  it('uses the organization basis and sums decimal amounts in its base currency', async () => {
    const { data, meta } = await report.getReport(query);
    expect(getCategoryTotals).toHaveBeenCalledWith(query, AccountingBasis.Cash);
    expect(meta.formattedDateRange).toBe('From 01 May 2026 to 31 May 2026');
    expect(data.total).toEqual({
      amount: 0.3,
      currencyCode: 'EUR',
      formattedAmount: '€0.30',
    });

    const { table: result, query: applied } = await table.table(query);
    expect(applied).toEqual({ ...query, basis: AccountingBasis.Cash });
    expect(result.columns.map(({ label }) => label)).toEqual([
      'Category',
      'Amount',
    ]);
    expect(
      result.rows.map(({ cells }) => cells.map(({ value }) => value)),
    ).toEqual([
      ['Meals', '€0.10'],
      ['Travel', '€0.20'],
      ['Total', '€0.30'],
    ]);
  });

  it('shows an empty table without a total row when there are no postings', async () => {
    getCategoryTotals.mockResolvedValue([]);
    const result = await table.table({});
    expect(result.meta.formattedDateRange).toBe('All dates');
    expect(result.table.rows).toEqual([]);
  });

  it.each([
    [{ fromDate: query.fromDate }, 'From 01 May 2026'],
    [{ toDate: query.toDate }, 'To 31 May 2026'],
  ])('supports an open-ended date range of %j', async (filter, label) => {
    const { meta } = await report.getReport(filter);
    expect(meta.formattedDateRange).toEqual(label);
  });

  it('rejects impossible dates and inverted date ranges', async () => {
    const invalid = Object.assign(new ExpensesByCategoryQueryDto(), {
      fromDate: '2026-02-30',
    });
    expect(await validate(invalid)).toHaveLength(1);
    await expect(
      report.getReport({ ...query, toDate: '2026-04-30' }),
    ).rejects.toThrow(BadRequestException);
    expect(getCategoryTotals).not.toHaveBeenCalled();
  });

  it('keeps credits negative and category text literal across exports', async () => {
    getCategoryTotals.mockResolvedValue([
      { id: 4, category: '=Meals & Travel', amount: '-12.50' },
    ]);
    const exporter = module.get(ExpensesByCategoryExportInjectable);
    const csv = await exporter.csv(query);
    expect(csv).toBe(
      "Category,Amount\n'=Meals & Travel,-€12.50\nTotal,-€12.50",
    );
    const workbook = xlsx.read(await exporter.xlsx(query), { type: 'buffer' });
    const sheet = workbook.Sheets['Expense Summary by Category'];
    expect(sheet.A2).toMatchObject({ t: 's', v: '=Meals & Travel' });
    expect(sheet.B2.v).toBe('-€12.50');
    await exporter.pdf(query);
    const [pdfTable, company, title, range] = convertToPdf.mock.lastCall;
    expect(pdfTable.rows[0].cells[0].value).toBe('=Meals &amp; Travel');
    expect([company, title, range]).toEqual([
      'Example Co.',
      'Expense Summary by Category',
      'From 01 May 2026 to 31 May 2026',
    ]);
  });
});
