import { Button, Classes } from '@blueprintjs/core';
import { ListIcon, MagnifyingGlassIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import { FormattedMessage as T } from '@/components';
import { useGetUniversalSearchTypeOptions } from '@/containers/UniversalSearch/utils';

export function DashboardTopbarSubscriptionMessage() {
  return (
    <div className="dashboard__topbar-subscription-msg">
      <span>
        <T id={'dashboard.subscription_msg.period_over'} />
      </span>
    </div>
  );
}

/**
 * Renders the sidebar toggle with a localized accessible name.
 */
export function DashboardHamburgerButton({
  expanded,
  ...props
}: React.ComponentProps<typeof Button> & { expanded: boolean }) {
  return (
    <Button
      minimal
      icon={<ListIcon color="var(--color-sidebar-toggle)" />}
      {...props}
      aria-label={intl.get('menu')}
      aria-expanded={expanded}
    />
  );
}

/**
 * Dashboard quick search button.
 */
export function DashboardQuickSearchButton(
  rest: React.ComponentProps<typeof Button>,
) {
  const searchTypeOptions = useGetUniversalSearchTypeOptions();

  // Can't continue if there is no any search type option.
  if (searchTypeOptions.length <= 0) {
    return null;
  }
  return (
    <Button
      className={Classes.MINIMAL}
      icon={<MagnifyingGlassIcon />}
      text={<T id={'quick_find'} />}
      {...rest}
    />
  );
}
