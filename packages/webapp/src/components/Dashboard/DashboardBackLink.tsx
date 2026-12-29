import { ArrowLeftIcon } from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useDashboardBreadcrumbs } from './useDashboardBreadcrumbs';
import { If, FormattedMessage as T } from '@/components';
import { withDashboard } from '@/containers/Dashboard/withDashboard';

interface DashboardBackLinkProps {
  dashboardBackLink: boolean | string;
}

/**
 * Links the topbar back to the configured list or parent breadcrumb.
 */
function DashboardBackLink({ dashboardBackLink }: DashboardBackLinkProps) {
  const history = useHistory();
  const breadcrumbs = useDashboardBreadcrumbs();
  const crumb = breadcrumbs[breadcrumbs.length - 2];

  const handleClick = (event: React.MouseEvent) => {
    const url =
      typeof dashboardBackLink === 'string'
        ? dashboardBackLink
        : crumb?.match.url;
    if (url) {
      history.push(url);
    }
    event.preventDefault();
  };

  return (
    <If condition={!!(dashboardBackLink && crumb)}>
      <div className="dashboard__back-link">
        <a href="#no-link" onClick={handleClick}>
          <ArrowLeftIcon /> <T id={'back_to_list'} />
        </a>
      </div>
    </If>
  );
}

export default FF.pipe(
  DashboardBackLink,
  withDashboard(({ dashboardBackLink }) => ({
    dashboardBackLink,
  })),
);
