import {
  Button,
  NavbarGroup,
  Classes,
  NavbarDivider,
  Alignment,
  Switch,
  Tooltip,
} from '@blueprintjs/core';
import * as FF from 'fp-ts/function';
import React from 'react';
import { useHistory } from 'react-router-dom';
import { withCashflowAccountsTableActions } from '../AccountTransactions/withCashflowAccountsTableActions';
import { useCashFlowAccountsContext } from './CashFlowAccountsProvider';
import type { WithCashflowAccountsTableActionsProps } from '../AccountTransactions/withCashflowAccountsTableActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import {
  DashboardActionsBar,
  DashboardSearchButton,
  Can,
  Icon,
  FormattedMessage as T,
  FeatureCan,
} from '@/components';
import { ACCOUNT_TYPE, Features } from '@/constants';
import { CashflowAction, AbilitySubject } from '@/constants/abilityOption';
import { DialogsName } from '@/constants/dialogs';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { AccountDialogAction } from '@/containers/Dialogs/AccountDialog/utils';
import {
  useDashboardMeta,
  useRefreshCashflowAccounts,
  useSubscription,
} from '@/hooks/query';
import { useOpenPlaidConnect } from '@/hooks/utils/useOpenPlaidConnect';
import { CreditCard2Icon } from '@/icons/CreditCard2';

interface CashFlowAccountsActionsBarInnerProps
  extends Pick<WithDialogActionsProps, 'openDialog'>,
    Pick<
      WithCashflowAccountsTableActionsProps,
      'setCashflowAccountsTableState'
    > {
  searchKeyword?: string;
}

/**
 * Cash Flow accounts actions bar.
 */
function CashFlowAccountsActionsBarInner({
  searchKeyword = '',
  // #withDialogActions
  openDialog,

  // #withCashflowAccountsTableActions
  setCashflowAccountsTableState,
}: CashFlowAccountsActionsBarInnerProps) {
  const { refresh } = useRefreshCashflowAccounts();
  const { isCashFlowAccountsFetching } = useCashFlowAccountsContext();
  const history = useHistory();
  const { data: dashboard } = useDashboardMeta();
  const { isSubscriptionActive, isSuccess, isLoading } = useSubscription();
  const isCloud = dashboard?.isBigcapitalCloud === true;
  const requiresSubscription = isCloud && isSuccess && !isSubscriptionActive;

  // Opens the Plaid popup.
  const { openPlaidAsync, isPlaidLoading } = useOpenPlaidConnect();

  // Handle refresh button click.
  const handleRefreshBtnClick = () => {
    refresh();
  };
  // Handle add cash account.
  const handleAddCashAccount = () => {
    openDialog(DialogsName.AccountForm, {
      action: AccountDialogAction.NewDefinedType,
      accountType: ACCOUNT_TYPE.CASH,
    });
  };
  // Handle add bank account.
  const handleAddBankAccount = () => {
    openDialog(DialogsName.AccountForm, {
      action: AccountDialogAction.NewDefinedType,
      accountType: ACCOUNT_TYPE.BANK,
    });
  };
  // Handle inactive switch changing.
  const handleInactiveSwitchChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const checked = event.target.checked;
    setCashflowAccountsTableState({ inactiveMode: checked });
  };
  /** Handles the connect button click by routing unpaid Cloud users to Billing. */
  const handleConnectToBank = () => {
    if (requiresSubscription) {
      history.push('/preferences/billing');
      return;
    }
    void openPlaidAsync();
  };

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <Can I={CashflowAction.Create} a={AbilitySubject.Cashflow}>
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon={'plus-24'} iconSize={20} />}
            text={<T id={'banking.label.add_cash_account'} />}
            onClick={handleAddCashAccount}
          />
          <Button
            className={Classes.MINIMAL}
            icon={<Icon icon={'plus-24'} iconSize={20} />}
            text={<T id={'banking.label.add_bank_account'} />}
            onClick={handleAddBankAccount}
          />
          <NavbarDivider />
        </Can>
        <NavbarDivider />
        <Switch
          labelElement={<T id={'inactive'} />}
          defaultChecked={false}
          onChange={handleInactiveSwitchChange}
        />
      </NavbarGroup>

      <NavbarGroup align={Alignment.RIGHT}>
        <FeatureCan feature={Features.BankSyncing}>
          <Tooltip
            disabled={!requiresSubscription}
            content={<T id="billing.bank_connection_requires_subscription" />}
          >
            <Button
              className={Classes.MINIMAL}
              text={<T id="banking.label.connect_bank" />}
              icon={<CreditCard2Icon />}
              endIcon={requiresSubscription ? 'lock' : undefined}
              onClick={handleConnectToBank}
              disabled={isPlaidLoading || (isCloud && isLoading)}
            />
          </Tooltip>
          <NavbarDivider />
        </FeatureCan>
        <DashboardSearchButton
          value={searchKeyword}
          onChange={(searchKeyword) =>
            setCashflowAccountsTableState({ searchKeyword })
          }
          isLoading={isCashFlowAccountsFetching}
        />
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<Icon icon="refresh-16" iconSize={14} />}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}
export const CashFlowAccountsActionsBar = FF.pipe(
  CashFlowAccountsActionsBarInner,
  withCashflowAccountsTableActions,
  withDialogActions,
);
