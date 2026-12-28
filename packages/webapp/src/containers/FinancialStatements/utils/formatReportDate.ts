import moment from 'moment';

/**
 * Keep API date filters in YYYY-MM-DD format across display languages.
 */
export const formatReportDate = (date: string | Date | null) =>
  date ? moment(date).locale('en').format('YYYY-MM-DD') : '';
