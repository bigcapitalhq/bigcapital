import { Button, Popover, PopupKind } from '@blueprintjs/core';
import { DateRangePicker } from '@blueprintjs/datetime';
import { formatISO, parseISO } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { useState } from 'react';

const periodDate = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

export function DashboardDateRangeButton({ initialStart, initialEnd }) {
  const [range, setRange] = useState(() => [
    parseISO(initialStart),
    parseISO(initialEnd),
  ]);
  const [isOpen, setIsOpen] = useState(false);
  const [start, end] = range;

  function handleRangeChange(nextRange) {
    const [nextStart, nextEnd] = nextRange;
    if (nextStart && nextEnd) {
      setRange(nextRange);
      setIsOpen(false);
    }
  }

  return (
    <Popover
      isOpen={isOpen}
      onInteraction={setIsOpen}
      placement="bottom-start"
      popupKind={PopupKind.DIALOG}
      shouldReturnFocusOnClose
      content={
        <div role="dialog" aria-label="Date range picker">
          <DateRangePicker
            allowSingleDayRange
            defaultValue={range}
            locale={enUS}
            onChange={handleRangeChange}
          />
        </div>
      }
    >
      <Button
        type="button"
        active={isOpen}
        variant="minimal"
        icon="calendar"
        endIcon="caret-down"
      >
        {'Date Range: '}
        <time dateTime={formatISO(start, { representation: 'date' })}>
          {periodDate.format(start)}
        </time>
        {' – '}
        <time dateTime={formatISO(end, { representation: 'date' })}>
          {periodDate.format(end)}
        </time>
      </Button>
    </Popover>
  );
}
