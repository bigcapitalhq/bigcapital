import { Tooltip } from '@blueprintjs/core';
import styles from './DashboardChartTooltip.module.css';
import { formatDashboardAmount } from './dashboardFormat';

export function DashboardChartTooltip({
  active,
  label,
  payload,
  formatLabel,
  formatValue = formatDashboardAmount,
}) {
  const points = payload?.filter(({ value }) => value != null);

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
            <div key={point.dataKey}>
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
