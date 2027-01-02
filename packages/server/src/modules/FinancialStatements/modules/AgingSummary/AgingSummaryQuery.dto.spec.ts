import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ARAgingSummaryQueryDto } from '../ARAgingSummary/ARAgingSummaryQuery.dto';
import { APAgingSummaryQueryDto } from '../APAgingSummary/APAgingSummaryQuery.dto';

describe.each([
  ['ARAgingSummaryQueryDto', ARAgingSummaryQueryDto],
  ['APAgingSummaryQueryDto', APAgingSummaryQueryDto],
])('%s', (_name, QueryDto) => {
  /**
   * Returns the names of the query parameters that fail validation.
   */
  const invalidParams = async (query: Record<string, string>) => {
    const dto = plainToInstance<object, object>(QueryDto, query);
    const errors = await validate(dto);
    return errors.map((error) => error.property);
  };

  it.each([
    ['agingPeriods', '0'],
    ['agingPeriods', '2.5'],
    ['agingPeriods', '13'],
    ['agingDaysBefore', '0'],
    ['agingDaysBefore', '1.5'],
    ['agingDaysBefore', '501'],
    ['asDate', '2026-02-30'],
    ['asDate', '2026-01'],
    ['asDate', '2026-01-31T12:00:00Z'],
    ['asDate', '2026-01-31T00:30:00+02:00'],
    ['asDate', '2026-01-30T23:30:00-05:00'],
  ])('rejects %s=%s', async (param, value) => {
    expect(await invalidParams({ [param]: value })).toEqual([param]);
  });

  it.each([
    {},
    { agingPeriods: '1', agingDaysBefore: '1' },
    { agingPeriods: '12', agingDaysBefore: '500' },
    { asDate: '2028-02-29' },
  ])('accepts %j', async (query) => {
    expect(await invalidParams(query)).toEqual([]);
  });
});
