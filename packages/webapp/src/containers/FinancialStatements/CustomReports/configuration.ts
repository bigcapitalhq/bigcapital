import moment from 'moment';
import * as qs from 'qs';
import { inferDateRange } from '../dateRange';
import type { components } from '@bigcapital/sdk-ts';
import { parseDateRangeQuery } from '@/utils';

export type SavedReport = components['schemas']['CustomReportDto'];
export type NewReport = components['schemas']['CreateCustomReportDto'];
export type ReportSettings = Record<string, unknown>;

/** Capture applied form values without including the report ID or transient URL state. */
export function captureSettings(
  settings: object,
  search: string,
): ReportSettings {
  const config: ReportSettings = {};
  for (const [key, value] of Object.entries(settings)) {
    if (value == null || key === 'customReportId') continue;
    if (key.endsWith('Ids') && Array.isArray(value))
      config[key] = value.map(Number);
    else if (['agingDaysBefore', 'agingPeriods'].includes(key))
      config[key] = Number(value);
    else config[key] = value;
  }
  const preset = new URLSearchParams(search).get('dateRange');
  if (
    typeof config.fromDate === 'string' &&
    typeof config.toDate === 'string'
  ) {
    const inferred = inferDateRange(config.fromDate, config.toDate);
    if (preset && preset === inferred && preset !== 'custom') {
      config.dateRange = preset;
      delete config.fromDate;
      delete config.toDate;
    } else config.dateRange = 'custom';
  }
  return config;
}

/** Resolve relative periods at open time and feed the existing report query parser. */
export function reportLink(report: SavedReport) {
  const config: ReportSettings = { ...report.configuration };
  const preset = config.dateRange;
  if (
    typeof preset === 'string' &&
    preset !== 'custom' &&
    preset !== 'all_dates'
  ) {
    const range = parseDateRangeQuery(preset);
    config.fromDate = moment(range.fromDate).format('YYYY-MM-DD');
    config.toDate = moment(range.toDate).format('YYYY-MM-DD');
  }
  return (
    '/financial-reports/' +
    report.reportType +
    '?' +
    qs.stringify(
      { ...config, customReportId: report.id },
      { arrayFormat: 'repeat' },
    )
  );
}
