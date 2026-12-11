import { Intent, Menu, MenuDivider, MenuItem } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';
import { Can, Icon } from '@/components';
import {
  AbilitySubject,
  AccountAction,
  CashflowAction,
} from '@/constants/abilityOption';
import { ACCOUNT_TYPE } from '@/constants/accountTypes';
import {
  getAddMoneyInOptions,
  getAddMoneyOutOptions,
} from '@/constants/cashflowOptions';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { AccountDialogAction } from '@/containers/Dialogs/AccountDialog/utils';
import {
  useAlertActions,
  useDialogActions,
  useDrawerActions,
} from '@/hooks/state/dashboard';

export function CashFlowAccountActionsMenu({
  account,
}: {
  account: BankingAccountsListResponse[number];
}) {
  const history = useHistory();
  const { openAlert } = useAlertActions();
  const { openDialog } = useDialogActions();
  const { openDrawer } = useDrawerActions();
  const accountId = account.id;

  return (
    <Menu>
      <MenuItem
        icon={<Icon icon="reader-18" />}
        text={intl.get('view_details')}
        onClick={() => openDrawer(DRAWERS.ACCOUNT_DETAILS, { accountId })}
      />
      {account.accountType === ACCOUNT_TYPE.BANK && (
        <Can I={CashflowAction.Reconcile} a={AbilitySubject.Cashflow}>
          <MenuItem
            icon={<Icon icon="tick-circle" />}
            text={intl.get('banking.reconciliation.action')}
            onClick={() => history.push(`/reconcile?accountId=${accountId}`)}
          />
          <MenuItem
            icon={<Icon icon="reader-18" />}
            text={intl.get('banking.reconciliation.history')}
            onClick={() =>
              history.push(`/cashflow-accounts/${accountId}/reconciliations`)
            }
          />
        </Can>
      )}
      <Can I={CashflowAction.Create} a={AbilitySubject.Cashflow}>
        <MenuDivider />
        <MenuItem
          text={intl.get('cash_flow_money_in')}
          icon={<Icon icon="arrow-downward" />}
        >
          {getAddMoneyInOptions().map(({ name, value }) => (
            <MenuItem
              key={value}
              text={name}
              onClick={() =>
                openDialog('money-in', {
                  account_type: value,
                  account_id: accountId,
                  account_name: name,
                })
              }
            />
          ))}
        </MenuItem>
        <MenuItem
          text={intl.get('cash_flow_money_out')}
          icon={<Icon icon="arrow-upward" />}
        >
          {getAddMoneyOutOptions().map(({ name, value }) => (
            <MenuItem
              key={value}
              text={name}
              onClick={() =>
                openDialog('money-out', {
                  account_type: value,
                  account_id: accountId,
                  account_name: name,
                })
              }
            />
          ))}
        </MenuItem>
      </Can>
      <Can I={AccountAction.Edit} a={AbilitySubject.Account}>
        <MenuDivider />
        <MenuItem
          icon={<Icon icon="pen-18" />}
          text={intl.get('edit_account')}
          onClick={() =>
            openDialog(DialogsName.AccountForm, {
              action: AccountDialogAction.Edit,
              accountId,
            })
          }
        />
        <MenuItem
          text={intl.get(
            account.active ? 'inactivate_account' : 'activate_account',
          )}
          icon={<Icon icon={account.active ? 'pause-16' : 'play-16'} />}
          onClick={() =>
            openAlert(
              account.active ? 'account-inactivate' : 'account-activate',
              {
                accountId,
              },
            )
          }
        />
      </Can>
      <Can I={CashflowAction.Delete} a={AbilitySubject.Cashflow}>
        <MenuDivider />
        <MenuItem
          text={intl.get('delete_account')}
          icon={<Icon icon="trash-16" />}
          intent={Intent.DANGER}
          onClick={() => openAlert('account-delete', { accountId })}
        />
      </Can>
    </Menu>
  );
}
