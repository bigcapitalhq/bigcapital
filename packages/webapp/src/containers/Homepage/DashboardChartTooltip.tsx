import { Tooltip } from '@blueprintjs/core';
import styles from './DashboardChartTooltip.module.css';
import {
  formatDashboardAmount,
  type DashboardAmountFormatter,
} from './dashboardFormat';
import type { TooltipContentProps } from 'recharts';

interface DashboardChartTooltipProps
  extends Partial<Pick<TooltipContentProps, 'active' | 'label' | 'payload'>> {
  formatLabel?: (label: string | number) => string;
  formatValue?: DashboardAmountFormatter;
}

export function DashboardChartTooltip({
  active,
  label,
  payload,
  formatLabel,
  formatValue = formatDashboardAmount,
}: DashboardChartTooltipProps) {
  const points = payload?.filter(
    (point): point is typeof point & { value: number } =>
      typeof point.value === 'number',
  );

  if (!active || label == null || !points?.length) {
    return null;
  }

  return (
    <Tooltip
      isOpen
      usePortal={false}
      openOnTargetFocus={false}
      placement="right"
      popoverClassName={styles.popover}
      content={
        <div role="status" aria-live="polite">
          <div>{formatLabel ? formatLabel(label) : label}</div>
          {points.map((point) => (
            <div
              key={
                typeof point.dataKey === 'function'
                  ? point.graphicalItemId
                  : point.dataKey
              }
            >
              <span>{point.name}</span>
              {': '}
              {formatValue(point.value)}
            </div>
          ))}
        </div>
      }
    >
      <span className={styles.anchor} aria-hidden="true" />
    </Tooltip>
  );
}
