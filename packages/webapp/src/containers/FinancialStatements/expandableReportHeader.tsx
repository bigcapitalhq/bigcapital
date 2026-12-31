import { Button } from '@blueprintjs/core';
import { CaretDownIcon, CaretRightIcon } from '@blueprintjs/icons/next';
import styled from 'styled-components';
import type { FinancialStatementColumn } from './FinancialStatementTable';
import type { MouseEvent } from 'react';

/** Prevents a click on the disclosure button from selecting the header. */
function stopHeaderSelection(event: MouseEvent) {
  event.stopPropagation();
}

/** Adds a control for expanding or collapsing every group in a financial report. */
export function expandableReportHeader(
  label: string,
  toggleLabel: string,
): FinancialStatementColumn['header'] {
  /** Toggles every group while keeping the server's column label. */
  return function ExpandableReportHeader({ table }) {
    const expanded = table.getIsAllRowsExpanded();
    return (
      <>
        <ExpandAllButton
          minimal
          size="small"
          icon={expanded ? <CaretDownIcon /> : <CaretRightIcon />}
          aria-label={toggleLabel}
          aria-expanded={expanded}
          disabled={!table.getCanSomeRowsExpand()}
          onMouseDown={stopHeaderSelection}
          onClick={table.getToggleAllRowsExpandedHandler()}
        />
        <span title={label}>{label}</span>
      </>
    );
  };
}

const ExpandAllButton = styled(Button)`
  pointer-events: auto;
`;
