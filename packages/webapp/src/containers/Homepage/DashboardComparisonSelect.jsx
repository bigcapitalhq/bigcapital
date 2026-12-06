import { Button, Classes, MenuItem } from '@blueprintjs/core';
import { Select } from '@blueprintjs/select';
import { dashboardComparisonLabels } from './dashboardData';

const comparisonOptions = Object.keys(dashboardComparisonLabels);

function handleComparisonKeyDown(event) {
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

export function DashboardComparisonSelect({ comparison, onComparisonChange }) {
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
