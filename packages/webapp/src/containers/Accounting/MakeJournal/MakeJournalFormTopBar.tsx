import { Alignment, NavbarGroup, Classes } from '@blueprintjs/core';
import React from 'react';
import { useMakeJournalFormContext } from './MakeJournalProvider';
import { useSetPrimaryBranchToForm } from './utils';
import {
  BranchSelect,
  Can,
  FormTopbar,
  DetailsBarSkeletonBase,
  FormBranchSelectButton,
} from '@/components';
import { Features } from '@/constants';
import { AbilitySubject, ManualJournalAction } from '@/constants/abilityOption';
import { UseJournalTemplateButton } from '@/containers/Accounting/JournalTemplates/UseJournalTemplateButton';
import { useFeatureCan } from '@/hooks/state';

/**
 * Make journal form topbar.
 */
export function MakeJournalFormTopBar() {
  const { featureCan } = useFeatureCan();
  const { isNewMode } = useMakeJournalFormContext();
  const showBranches = featureCan(Features.Branches);

  // Sets the primary branch to form.
  useSetPrimaryBranchToForm();

  if (!showBranches && !isNewMode) {
    return null;
  }

  return (
    <FormTopbar>
      <NavbarGroup align={Alignment.LEFT}>
        {showBranches && <MakeJournalFormSelectBranch />}
        {isNewMode && (
          <Can I={ManualJournalAction.View} a={AbilitySubject.ManualJournal}>
            <UseJournalTemplateButton />
          </Can>
        )}
      </NavbarGroup>
    </FormTopbar>
  );
}

function MakeJournalFormSelectBranch() {
  const { branches, isBranchesLoading } = useMakeJournalFormContext();

  return isBranchesLoading ? (
    <DetailsBarSkeletonBase className={Classes.SKELETON} />
  ) : (
    <BranchSelect
      name={'branchId'}
      branches={branches}
      input={FormBranchSelectButton}
      popoverProps={{ minimal: true }}
      fill={false}
    />
  );
}
