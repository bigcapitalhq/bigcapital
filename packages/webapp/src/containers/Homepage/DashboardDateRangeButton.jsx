import { Button, Classes, Popover, PopupKind } from '@blueprintjs/core';
import { DateRangePicker } from '@blueprintjs/datetime';
import { formatISO } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { useState } from 'react';
import { getDateRangePickerOptions } from './getDateRangePickerOptions';
import { useCurrentOrganizationMetadata } from '@/hooks/query/organization/queries';

const periodDate = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

export function DashboardDateRangeButton({ range, onRangeChange }) {
  const fiscalYear = useCurrentOrganizationMetadata()?.fiscalYear;
  const { maxDate, shortcuts } = getDateRangePickerOptions(fiscalYear);
  const [isOpen, setIsOpen] = useState(false);
  const [start, end] = range;

  function handleRangeChange(nextRange) {
    const [nextStart, nextEnd] = nextRange;
    if (nextStart && nextEnd) {
      onRangeChange(nextRange);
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
            maxDate={maxDate}
            onChange={handleRangeChange}
            shortcuts={shortcuts}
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
        <span className={Classes.TEXT_MUTED}>{'Date Range: '}</span>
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
