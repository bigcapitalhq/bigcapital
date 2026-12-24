// @ts-nocheck
import { Menu, MenuItem, MenuDivider } from '@blueprintjs/core';
import React from 'react';
import { useHistory, useLocation } from 'react-router-dom';
import PreferencesSidebarContainer from './PreferencesSidebarContainer';
import { FormattedMessage as T } from '@/components';
import { PreferencesMenu } from '@/constants/preferencesMenu';
import { useDashboardMeta } from '@/hooks/query';
import { useFeatureCan } from '@/hooks/state/feature';
import { useAbilitiesFilter } from '@/hooks/utils/useAbilityContext';

import '@/style/pages/Preferences/Sidebar.scss';

/**
 * Preferences sidebar.
 */
export default function PreferencesSidebar() {
  const history = useHistory();
  const location = useLocation();
  const { featureCan } = useFeatureCan();
  const { data: dashboardMeta } = useDashboardMeta();
  const filterByAbility = useAbilitiesFilter();
  const visiblePreferences = filterByAbility(PreferencesMenu);

  /** Hide preferences for features unavailable to this organization. */
  const items = visiblePreferences
    .filter((item) => {
      if (item.cloudOnly && !dashboardMeta?.isBigcapitalCloud) {
        return false;
      }
      if (item.selfHostedOnly && dashboardMeta?.isBigcapitalCloud !== false) {
        return false;
      }
      if (item.feature && !featureCan(item.feature)) {
        return false;
      }
      return true;
    })
    .map((item) =>
      item.divider ? (
        <MenuDivider title={item.title} />
      ) : (
        <MenuItem
          active={item.href && item.href === location.pathname}
          text={item.text}
          label={item.label}
          disabled={item.disabled}
          onClick={() => {
            history.push(item.href);
          }}
        />
      ),
    );

  return (
    <PreferencesSidebarContainer>
      <div className="preferences-sidebar__head">
        <h2>{<T id={'preferences'} />}</h2>
      </div>

      <Menu className="preferences-sidebar__menu">{items}</Menu>
    </PreferencesSidebarContainer>
  );
}
