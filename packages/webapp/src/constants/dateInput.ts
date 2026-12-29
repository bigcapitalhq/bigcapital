/**
 * Default range for date fields. Blueprint's own default only accepts dates
 * from 20 years ago up to 6 months ahead, so older history and future-dated
 * entries (loan schedules, post-dated payments) show "Out of range".
 */
export const DATE_INPUT_MIN_DATE = new Date(1900, 0, 1);
export const DATE_INPUT_MAX_DATE = new Date(2200, 11, 31);
