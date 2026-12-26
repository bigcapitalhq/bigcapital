import { Classes, Button } from '@blueprintjs/core';
import { FunnelIcon } from '@blueprintjs/icons/next';
import classNames from 'classnames';
import React from 'react';
import intl from 'react-intl-universal';
import { T } from '@/components';

interface DashboardFilterButtonProps {
  conditionsCount: number;
}

/**
 * Dashboard advanced filter button.
 */
export function DashboardFilterButton({
  conditionsCount,
}: DashboardFilterButtonProps) {
  return (
    <Button
      className={classNames(Classes.MINIMAL, 'button--filter', {
        'has-active-filters': conditionsCount > 0,
      })}
      text={
        conditionsCount > 0 ? (
          intl.get('count_filters_applied', { count: conditionsCount })
        ) : (
          <T id={'filter'} />
        )
      }
      icon={<FunnelIcon />}
    />
  );
}
