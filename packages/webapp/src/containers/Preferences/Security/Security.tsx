import classNames from 'classnames';
import * as FF from 'fp-ts/function';
import React, { useEffect } from 'react';
import intl from 'react-intl-universal';
import styled from 'styled-components';
import { OrganizationTwoFactorSetting } from './OrganizationTwoFactorSetting';
import { TwoFactorSettings } from './TwoFactorSettings';
import { WebAuthnSettings } from './WebAuthnSettings';
import type { WithDashboardActionsProps } from '@/containers/Dashboard/withDashboardActions';
import { Card } from '@/components';
import { CLASSES } from '@/constants/classes';
import { withDashboardActions } from '@/containers/Dashboard/withDashboardActions';

type SecurityPreferencesProps = Pick<
  WithDashboardActionsProps,
  'changePreferencesPageTitle'
>;

/**
 * Shows personal two-factor and passkey settings and the organization's two-factor policy.
 */
function SecurityPreferences({
  // #withDashboardActions
  changePreferencesPageTitle,
}: SecurityPreferencesProps) {
  useEffect(() => {
    changePreferencesPageTitle(intl.get('security.title'));
  }, [changePreferencesPageTitle]);

  return (
    <div className={classNames(CLASSES.PREFERENCES_PAGE_INSIDE_CONTENT)}>
      <SecurityCard>
        <TwoFactorSettings />
        <OrganizationTwoFactorSetting />
      </SecurityCard>
      <SecurityCard>
        <WebAuthnSettings />
      </SecurityCard>
    </div>
  );
}

const SecurityCard = styled(Card)`
  padding: 20px;
  max-width: 720px;

  & + & {
    margin-top: 16px;
  }
`;

export const Security = FF.pipe(SecurityPreferences, withDashboardActions);
