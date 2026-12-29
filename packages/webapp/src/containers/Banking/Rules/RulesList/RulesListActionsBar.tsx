import {
  Alignment,
  Button,
  Classes,
  Intent,
  NavbarGroup,
} from '@blueprintjs/core';
import {
  ArrowArcLeftIcon,
  FloppyDiskIcon,
  PlusIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import { useRulesListBoot } from './RulesListBoot';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import { Can, DashboardActionsBar, DashboardSearchButton } from '@/components';
import { AbilitySubject, BankRuleAction } from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';

function RulesListActionsBarRoot({
  // #withDialogActions
  openDialog,
}: WithDialogActionsProps) {
  const {
    searchKeyword,
    setSearchKeyword,
    isBankRulesFetching,
    hasOrderChanges,
    canReorderBankRules,
    isSavingOrder,
    revertOrder,
    submitOrder,
  } = useRulesListBoot();

  const handleCreateBtnClick = () => {
    openDialog(DialogsName.BankRuleForm);
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        {hasOrderChanges ? (
          <>
            <Button
              minimal
              intent={Intent.PRIMARY}
              icon={<FloppyDiskIcon />}
              text="Submit Order"
              loading={isSavingOrder}
              disabled={!canReorderBankRules}
              onClick={submitOrder}
            />
            <Button
              minimal
              icon={<ArrowArcLeftIcon />}
              text="Revert"
              disabled={isSavingOrder}
              onClick={revertOrder}
            />
          </>
        ) : (
          <Can I={BankRuleAction.Create} a={AbilitySubject.BankRule}>
            <Button
              className={Classes.MINIMAL}
              icon={<PlusIcon />}
              text={'New Bank Rule'}
              onClick={handleCreateBtnClick}
            />
          </Can>
        )}
      </NavbarGroup>
      <NavbarGroup align={Alignment.RIGHT}>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={setSearchKeyword}
          isLoading={isBankRulesFetching}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const RulesListActionsBar = FF.pipe(
  RulesListActionsBarRoot,
  withDialogActions,
);
