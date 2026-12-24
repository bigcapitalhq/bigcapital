import type { ResponsiveContainerProps } from 'recharts';

export type DashboardDateRange = [start: Date, end: Date];

export type DashboardChartSizeProps = Pick<
  ResponsiveContainerProps,
  'width' | 'height'
>;
