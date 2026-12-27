import { Button, Classes, Popover, PopupKind } from '@blueprintjs/core';
import {
  DateRangePicker,
  type DateRangePickerProps,
} from '@blueprintjs/datetime';
import { CalendarIcon, CaretDownIcon } from '@blueprintjs/icons/next';
import { formatISO } from 'date-fns';
import { ar, enUS, es, sv } from 'date-fns/locale';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { getDateRangePickerOptions } from './getDateRangePickerOptions';
import type { DashboardDateRange } from './dashboardTypes';
import { useAppIntlContext } from '@/components/AppIntlProvider';
import { useCurrentOrganizationMetadata } from '@/hooks/query/organization/queries';
import { useDateInputFormatter } from '@/hooks/useDateInputFormatter';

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
  const { formatDate } = useDateInputFormatter();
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
        icon={<CalendarIcon />}
        endIcon={<CaretDownIcon />}
      >
        <span className={Classes.TEXT_MUTED}>
          {intl.get('homepage.date_range.prefix')}{' '}
        </span>
        <time dateTime={formatISO(start, { representation: 'date' })}>
          {formatDate(start)}
        </time>
        {' – '}
        <time dateTime={formatISO(end, { representation: 'date' })}>
          {formatDate(end)}
        </time>
      </Button>
    </Popover>
  );
}
