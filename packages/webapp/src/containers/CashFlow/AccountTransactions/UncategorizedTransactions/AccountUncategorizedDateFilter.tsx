import { Button, Classes, Popover, Position } from '@blueprintjs/core';
import { CalendarIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import moment from 'moment';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { withBanking } from '../../withBanking';
import { withBankingActions } from '../../withBankingActions';
import { AccountTransactionsDateFilterForm } from '../AccountTransactionsDateFilter';
import type { WithBankingProps } from '../../withBanking';
import type { WithBankingActionsProps } from '../../withBankingActions';
import type { UncategorizedTransactionsFilter } from '../../withBankingActions';
import type { AccountTransactionsDateFilterFormValues } from '../AccountTransactionsDateFilter';
import type { FormikConfig, FormikHelpers } from 'formik';
import { Box } from '@/components';
import { useAppIntlContext } from '@/components/AppIntlProvider';

interface AccountUncategorizedDateFilterRootProps
  extends Pick<WithBankingProps, 'uncategorizedTransactionsFilter'> {}

/**
 * Opens the date filter and displays the selected transaction date range.
 */
function AccountUncategorizedDateFilterRoot({
  uncategorizedTransactionsFilter,
}: AccountUncategorizedDateFilterRootProps) {
  const { currentLocale, isRTL } = useAppIntlContext();
  const fromDate = uncategorizedTransactionsFilter?.fromDate;
  const toDate = uncategorizedTransactionsFilter?.toDate;
  const hasDateRange = !!fromDate && !!toDate;

  /**
   * Formats a filter date in the active locale, omitting the current year.
   */
  function formatDate(value: string) {
    const date = moment(value);
    return date.toDate().toLocaleDateString(currentLocale, {
      month: 'short',
      day: '2-digit',
      year: date.isSame(moment(), 'year') ? undefined : 'numeric',
    });
  }

  const buttonText = hasDateRange ? (
    <>
      {intl.get('date')}: {formatDate(fromDate)}{' '}
      <span className={Classes.TEXT_MUTED}>{isRTL ? '←' : '→'}</span>{' '}
      {formatDate(toDate)}
    </>
  ) : (
    intl.get('cash_flow.filters.date')
  );

  // Popover open state.
  const [isOpen, setIsOpen] = useState<boolean>(false);

  // Handle the filter form submitting.
  const handleSubmit = () => {
    setIsOpen(false);
  };

  return (
    <Popover
      content={
        <Box style={{ padding: 18 }}>
          <UncategorizedTransactionsDateFilter onSubmit={handleSubmit} />
        </Box>
      }
      position={Position.RIGHT}
      popoverClassName={Classes.POPOVER_CONTENT}
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
    >
      <Button
        size="small"
        intent={hasDateRange ? 'primary' : 'none'}
        variant="outlined"
        icon={<CalendarIcon />}
        onClick={() => setIsOpen(!isOpen)}
      >
        {buttonText}
      </Button>
    </Popover>
  );
}

export const AccountUncategorizedDateFilter = FF.pipe(
  AccountUncategorizedDateFilterRoot,
  withBanking(({ uncategorizedTransactionsFilter }) => ({
    uncategorizedTransactionsFilter,
  })),
);

interface UncategorizedTransactionsDateFilterProps
  extends Pick<WithBankingActionsProps, 'setUncategorizedTransactionsFilter'>,
    Pick<WithBankingProps, 'uncategorizedTransactionsFilter'> {
  onSubmit?: (values: UncategorizedTransactionsFilter) => void;
}

const toDateFilterString = (value: string | Date | null): string | undefined =>
  value == null
    ? undefined
    : typeof value === 'string'
      ? value
      : value.toISOString();

export const UncategorizedTransactionsDateFilter = FF.pipe(
  ({
    // #withBankingActions
    setUncategorizedTransactionsFilter,

    // #withBanking
    uncategorizedTransactionsFilter,

    // #ownProps
    onSubmit,
  }: UncategorizedTransactionsDateFilterProps) => {
    const initialValues: AccountTransactionsDateFilterFormValues = {
      period: 'all_dates',
      fromDate: uncategorizedTransactionsFilter?.fromDate ?? '',
      toDate: uncategorizedTransactionsFilter?.toDate ?? '',
    };

    const handleSubmit: FormikConfig<AccountTransactionsDateFilterFormValues>['onSubmit'] =
      (
        values: AccountTransactionsDateFilterFormValues,
        _helpers: FormikHelpers<AccountTransactionsDateFilterFormValues>,
      ) => {
        const filter: UncategorizedTransactionsFilter = {
          fromDate: toDateFilterString(values.fromDate),
          toDate: toDateFilterString(values.toDate),
        };
        setUncategorizedTransactionsFilter(filter);
        onSubmit?.(filter);
      };

    return (
      <AccountTransactionsDateFilterForm
        initialValues={initialValues}
        onSubmit={handleSubmit}
      />
    );
  },
  withBanking(({ uncategorizedTransactionsFilter }) => ({
    uncategorizedTransactionsFilter,
  })),
  withBankingActions,
);
