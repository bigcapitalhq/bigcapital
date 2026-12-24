import * as FF from 'fp-ts/function';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { useDashboardBreadcrumbs } from './useDashboardBreadcrumbs';
import { If, Icon } from '@/components';
import { FormattedMessage as T } from '@/components';
import { withDashboard } from '@/containers/Dashboard/withDashboard';

interface DashboardBackLinkProps {
  dashboardBackLink: boolean | string;
}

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
          <Icon icon={'arrow-left'} iconSize={18} /> <T id={'back_to_list'} />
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
