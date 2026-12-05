import { Button, MenuItem } from '@blueprintjs/core';
import { Select } from '@blueprintjs/select';
import { useState } from 'react';

const comparisonOptions = [
  'Previous period',
  'Previous week',
  'Previous month',
  'Previous year',
];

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

export function DashboardComparisonSelect({ initialComparison }) {
  const [comparison, setComparison] = useState(initialComparison);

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
          text={option}
          onClick={handleClick}
          onFocus={handleFocus}
        />
      )}
      menuProps={{ 'aria-label': 'Comparison period' }}
      onItemSelect={setComparison}
      popoverProps={{ minimal: true, matchTargetWidth: true }}
      popoverTargetProps={{
        'aria-label': 'Compare',
        onKeyDown: handleComparisonKeyDown,
      }}
    >
      <Button
        type="button"
        text={`Compare: ${comparison}`}
        variant="minimal"
        icon="greater-than"
        endIcon="caret-down"
      />
    </Select>
  );
}
