import { Tooltip } from '@blueprintjs/core';
import { useId, useRef, type MouseEvent } from 'react';
import intl from 'react-intl-universal';
import { getReportRowHelp, type ReportRow } from './accountReportGuideUtils';
import styles from '@/style/pages/Accounts/AccountFormDialog.module.scss';

interface ReportSheetProps {
  title: string;
  rows: ReportRow[];
  selected?: ReportRow;
}

/**
 * Explains an account type, a group of types, or a calculated report total.
 */
function ReportLine({ row, selected }: { row: ReportRow; selected: boolean }) {
  const tooltip = useRef<Tooltip>(null);
  const helpId = useId();

  /**
   * Move the tooltip anchor without re-rendering the report on every mouse move.
   */
  const trackPointer = (event: MouseEvent<HTMLLIElement>) => {
    const line = event.currentTarget;
    const bounds = line.getBoundingClientRect();
    line.style.setProperty('--pointer-x', `${event.clientX - bounds.left}px`);
    line.style.setProperty('--pointer-y', `${event.clientY - bounds.top}px`);
    tooltip.current?.reposition();
  };

  return (
    <Tooltip
      ref={tooltip}
      content={
        <span id={helpId} role="tooltip">
          {getReportRowHelp(row)}
        </span>
      }
      placement="right"
      transitionDuration={0}
      modifiers={{
        offset: { options: { offset: [0, 16] } },
        flip: { options: { altAxis: false, padding: 8 } },
        preventOverflow: { options: { altAxis: true, padding: 8 } },
      }}
      portalClassName={styles.reportTooltip}
      openOnTargetFocus={selected}
      renderTarget={
        /**
         * Listen on the whole row and use a separate anchor for positioning.
         */
        ({ ref, isOpen, ...targetProps }) => (
          <li
            {...targetProps}
            className={row.kind && styles[row.kind]}
            aria-current={selected || undefined}
            aria-describedby={isOpen ? helpId : undefined}
            onMouseMove={trackPointer}
          >
            <i ref={ref} className={styles.anchor} aria-hidden="true" />
            {row.sign && <span aria-hidden="true">{row.sign}</span>}
            {intl.get(row.label)}
          </li>
        )
      }
    />
  );
}

/**
 * Renders a compact financial statement with the selected account's section marked.
 */
export function AccountReportSheet({
  title,
  rows,
  selected,
}: ReportSheetProps) {
  return (
    <section className={styles.sheet} aria-label={title}>
      <h4>{title}</h4>
      <ul>
        {rows.map(
          /**
           * Marks the selected line while keeping the other rows out of the tab order.
           */
          (row) => (
            <ReportLine key={row.label} row={row} selected={row === selected} />
          ),
        )}
      </ul>
    </section>
  );
}
