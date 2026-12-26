import { Intent, Menu, MenuDivider, MenuItem } from '@blueprintjs/core';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FileLinesIcon,
  ListChecklistIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';
import { Can } from '@/components';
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
        icon={<FileLinesIcon />}
        text={intl.get('view_details')}
        onClick={() => openDrawer(DRAWERS.ACCOUNT_DETAILS, { accountId })}
      />
      {account.accountType === ACCOUNT_TYPE.BANK && (
        <Can I={CashflowAction.Reconcile} a={AbilitySubject.Cashflow}>
          <MenuItem
            icon={<ListChecklistIcon />}
            text={intl.get('banking.reconciliation.action')}
            onClick={() => history.push(`/reconcile?accountId=${accountId}`)}
          />
          <MenuItem
            icon={<FileLinesIcon />}
            text={intl.get('banking.reconciliation.history')}
            onClick={() =>
              history.push(`/bank-accounts/${accountId}/reconciliations`)
            }
          />
        </Can>
      )}
      <Can I={CashflowAction.Create} a={AbilitySubject.Cashflow}>
        <MenuDivider />
        <MenuItem
          text={intl.get('cash_flow_money_in')}
          icon={<ArrowDownIcon />}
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
        <MenuItem text={intl.get('cash_flow_money_out')} icon={<ArrowUpIcon />}>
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
          icon={<PencilIcon />}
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
          icon={account.active ? <PauseIcon /> : <PlayIcon />}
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
          icon={<TrashIcon />}
          intent={Intent.DANGER}
          onClick={() => openAlert('account-delete', { accountId })}
        />
      </Can>
    </Menu>
  );
}
