import { Button, Classes, Popover, PopupKind } from '@blueprintjs/core';
import {
  DateRangePicker,
  type DateRangePickerProps,
} from '@blueprintjs/datetime';
import { formatISO } from 'date-fns';
import { ar, enUS, es, sv } from 'date-fns/locale';
import { useMemo, useState } from 'react';
import intl from 'react-intl-universal';
import { getDateRangePickerOptions } from './getDateRangePickerOptions';
import type { DashboardDateRange } from './dashboardTypes';
import { useAppIntlContext } from '@/components/AppIntlProvider';
import { useCurrentOrganizationMetadata } from '@/hooks/query/organization/queries';

const calendarLocales = { ar, en: enUS, es, sv };

interface DashboardDateRangeButtonProps {
  range: DashboardDateRange;
  onRangeChange: (range: DashboardDateRange) => void;
}

export function DashboardDateRangeButton({
  range,
  onRangeChange,
}: DashboardDateRangeButtonProps) {
  const fiscalYear = useCurrentOrganizationMetadata()?.fiscalYear;
  const { currentLocale, direction } = useAppIntlContext();
  const periodDate = useMemo(
    () =>
      new Intl.DateTimeFormat(currentLocale, {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }),
    [currentLocale],
  );
  const calendarLocale =
    calendarLocales[currentLocale as keyof typeof calendarLocales] ?? enUS;
  const { maxDate, shortcuts } = getDateRangePickerOptions(fiscalYear);
  const [isOpen, setIsOpen] = useState(false);
  const [start, end] = range;

  const handleRangeChange: NonNullable<DateRangePickerProps['onChange']> = ([
    nextStart,
    nextEnd,
  ]) => {
    if (nextStart && nextEnd) {
      onRangeChange([nextStart, nextEnd]);
      setIsOpen(false);
    }
  };

  return (
    <Popover
      isOpen={isOpen}
      onInteraction={setIsOpen}
      placement="bottom-start"
      popupKind={PopupKind.DIALOG}
      shouldReturnFocusOnClose
      content={
        <div role="dialog" aria-label={intl.get('homepage.date_range.picker')}>
          <DateRangePicker
            allowSingleDayRange
            defaultValue={range}
            locale={calendarLocale}
            dayPickerProps={{ dir: direction }}
            maxDate={maxDate}
            onChange={handleRangeChange}
            shortcuts={shortcuts.map(({ dateRange, label }) => ({
              dateRange,
              label: intl.get(label),
            }))}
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
        <span className={Classes.TEXT_MUTED}>
          {intl.get('homepage.date_range.prefix')}{' '}
        </span>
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
