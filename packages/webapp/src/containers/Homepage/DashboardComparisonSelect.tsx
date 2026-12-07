import { Button, Classes, MenuItem } from '@blueprintjs/core';
import { Select } from '@blueprintjs/select';
import {
  dashboardComparisonLabels,
  type DashboardComparison,
} from './dashboardData';
import type { KeyboardEvent } from 'react';

const comparisonOptions = Object.keys(
  dashboardComparisonLabels,
) as DashboardComparison[];

function handleComparisonKeyDown(event: KeyboardEvent<HTMLElement>) {
  const { currentTarget, key } = event;
  if (
    key === 'Escape' &&
    currentTarget.getAttribute('aria-expanded') === 'true'
  ) {
    // The select keeps keyboard focus on its trigger when the menu opens.
    event.preventDefault();
    event.stopPropagation();
    currentTarget.click();
  }
}

interface DashboardComparisonSelectProps {
  comparison: DashboardComparison;
  onComparisonChange: (comparison: DashboardComparison) => void;
}

export function DashboardComparisonSelect({
  comparison,
  onComparisonChange,
}: DashboardComparisonSelectProps) {
  return (
    <Select
      items={comparisonOptions}
      filterable={false}
      itemRenderer={(
        option,
        { handleClick, handleFocus, id, modifiers, ref },
      ) => (
        <MenuItem
          key={option}
          id={id}
          ref={ref}
          roleStructure="listoption"
          active={modifiers.active}
          selected={option === comparison}
          text={dashboardComparisonLabels[option]}
          onClick={handleClick}
          onFocus={handleFocus}
        />
      )}
      menuProps={{ 'aria-label': 'Comparison period' }}
      onItemSelect={onComparisonChange}
      popoverProps={{ minimal: true, matchTargetWidth: true }}
      popoverTargetProps={{
        'aria-label': 'Compare',
        onKeyDown: handleComparisonKeyDown,
      }}
    >
      <Button
        type="button"
        variant="minimal"
        icon="greater-than"
        endIcon="caret-down"
      >
        <span className={Classes.TEXT_MUTED}>{'Compare: '}</span>
        {dashboardComparisonLabels[comparison]}
      </Button>
    </Select>
  );
}
