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
  const point = payload?.[0];

  if (!active || label == null || point?.value == null) {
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
          <div>
            <span>{point.name}</span>
            {': '}
            {formatValue(point.value)}
          </div>
        </div>
      }
    >
      <span className={styles.anchor} aria-hidden="true" />
    </Tooltip>
  );
}
