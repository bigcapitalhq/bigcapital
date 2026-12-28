import { Callout, Intent } from '@blueprintjs/core';
import classNames from 'classnames';
import React, { ReactNode } from 'react';
import styled from 'styled-components';
import { PreferencesPageLoader } from '../PreferencesPageLoader';
import type { AllSettings } from '@bigcapital/sdk-ts';
import { Card, FormattedMessage as T } from '@/components';
import { CLASSES } from '@/constants/classes';
import { useDashboardMeta, useSaveSettings, useSettings } from '@/hooks/query';

interface FeaturesFormContextValue {
  allSettings?: AllSettings;
  lockedFeatures: ReadonlySet<string>;
  isSelfHosted: boolean;
  saveSettingMutate: ReturnType<typeof useSaveSettings>['mutateAsync'];
}

const FeaturesFormContext = React.createContext<FeaturesFormContextValue>(
  {} as FeaturesFormContextValue,
);

interface FeaturesFormProviderProps {
  children: ReactNode;
}

/**
 * Loads saved preferences together with their server-defined locks.
 */
function FeaturesFormProvider({
  children,
  ...props
}: FeaturesFormProviderProps) {
  const { data: allSettings, isLoading: isSettingsLoading } = useSettings();
  const { data: meta, isPending } = useDashboardMeta();
  const { mutateAsync: saveSettingMutate } = useSaveSettings();
  const lockedFeatures = new Set<string>();
  for (const feature of meta?.features ?? []) {
    if (feature.isLocked) lockedFeatures.add(feature.name);
  }

  const provider: FeaturesFormContextValue = {
    allSettings,
    lockedFeatures,
    isSelfHosted: meta?.isBigcapitalCloud === false,
    saveSettingMutate,
  };

  return (
    <div
      className={classNames(
        CLASSES.PREFERENCES_PAGE_INSIDE_CONTENT,
        CLASSES.PREFERENCES_PAGE_INSIDE_CONTENT_ACCOUNTANT,
      )}
    >
      <FeaturesFormCard>
        {isSettingsLoading || isPending ? (
          <PreferencesPageLoader />
        ) : !meta || !allSettings ? (
          <Callout intent={Intent.DANGER}>
            <T id="features.load_error" />
          </Callout>
        ) : (
          <FeaturesFormContext.Provider value={provider} {...props}>
            {children}
          </FeaturesFormContext.Provider>
        )}
      </FeaturesFormCard>
    </div>
  );
}

const useFeaturesFormContext = () => React.useContext(FeaturesFormContext);

export { FeaturesFormProvider, useFeaturesFormContext };

const FeaturesFormCard = styled(Card)`
  padding: 25px;
`;
