import {
  Alignment,
  Button,
  NavbarDivider,
  NavbarGroup,
  SegmentedControl,
} from '@blueprintjs/core';
import React, { useEffect } from 'react';
import intl from 'react-intl-universal';
import { HomepageContent } from './HomepageContent.js';
import { HomepageProvider } from './HomepageProvider';
import { HomepageOverview } from './Overview/HomepageOverview';
import { OverviewPanelsDrawer } from './Overview/OverviewPanelsDrawer';
import {
  useHomepageView,
  useOverviewCompare,
  useOverviewPanels,
} from './Overview/useOverviewPrefs';
import type { HomepageView } from './Overview/useOverviewPrefs';
import type { WithDashboardActionsProps } from '@/containers/Dashboard/withDashboardActions';
import { DashboardActionsBar, DashboardInsider } from '@/components/Dashboard';
import { withDashboardActions } from '@/containers/Dashboard/withDashboardActions';
import { useCurrentOrganizationName } from '@/hooks/query';

type DashboardHomepageProps = WithDashboardActionsProps;

const VIEWS: HomepageView[] = ['overview', 'classic'];

/**
 * Dashboard homepage.
 */
function DashboardHomepage({
  // #withDashboardActions
  changePageTitle,
}: DashboardHomepageProps) {
  const organizationName = useCurrentOrganizationName();
  const [view, setView] = useHomepageView();
  const [compare, setCompare] = useOverviewCompare();
  const { panels, move, toggle, resize, reset } = useOverviewPanels();
  const [isPanelsOpen, setPanelsOpen] = React.useState(false);
  const priorYear = new Date().getFullYear() - 1;

  useEffect(() => {
    changePageTitle(organizationName);
  }, [organizationName, changePageTitle]);

  return (
    <DashboardInsider name="homepage">
      <DashboardActionsBar>
        <NavbarGroup>
          <SegmentedControl
            size="small"
            options={VIEWS.map((option) => ({
              value: option,
              label: intl.get(`homepage.overview.view_${option}`),
            }))}
            value={view}
            onValueChange={(value) => setView(value as HomepageView)}
          />
        </NavbarGroup>
        {view === 'overview' && (
          <NavbarGroup align={Alignment.RIGHT}>
            <span
              title={intl.get('homepage.overview.compare_hint', {
                year: priorYear,
              })}
            >
              <SegmentedControl
                size="small"
                options={[
                  {
                    value: 'off',
                    label: intl.get('homepage.overview.compare_off'),
                  },
                  {
                    value: 'prior',
                    label: intl.get('homepage.overview.compare_vs', {
                      year: priorYear,
                    }),
                  },
                ]}
                value={compare ? 'prior' : 'off'}
                onValueChange={(value) => setCompare(value === 'prior')}
              />
            </span>
            <NavbarDivider />
            <Button
              small
              onClick={() => setPanelsOpen(true)}
              data-testId="overview-panels"
            >
              {intl.get('homepage.overview.panels')}
            </Button>
          </NavbarGroup>
        )}
      </DashboardActionsBar>

      {view === 'overview' ? (
        <HomepageOverview compare={compare} panels={panels} />
      ) : (
        <HomepageProvider>
          <HomepageContent />
        </HomepageProvider>
      )}
      <OverviewPanelsDrawer
        isOpen={isPanelsOpen}
        panels={panels}
        onClose={() => setPanelsOpen(false)}
        onMove={move}
        onToggle={toggle}
        onResize={resize}
        onReset={reset}
      />
    </DashboardInsider>
  );
}

export const Homepage = withDashboardActions(DashboardHomepage);
