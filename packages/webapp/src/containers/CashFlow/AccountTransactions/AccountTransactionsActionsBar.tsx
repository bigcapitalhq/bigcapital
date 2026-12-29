import {
  Button,
  NavbarGroup,
  Classes,
  NavbarDivider,
  Alignment,
  Popover,
  Menu,
  MenuItem,
  PopoverInteractionKind,
  Position,
  Intent,
  Switch,
  Tooltip,
  MenuDivider,
} from '@blueprintjs/core';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowsCwIcon,
  CaretDownIcon,
  ClockIcon,
  DotsThreeIcon,
  FileArrowInIcon,
  FileArrowOutIcon,
  FileLinesIcon,
  GearIcon,
  GitBranchIcon,
  LinkSlashIcon,
  ListChecklistIcon,
  PauseIcon,
  PlayIcon,
  PrinterIcon,
  RssIcon,
  TrashIcon,
} from '@blueprintjs/icons/next';
import * as FF from 'fp-ts/function';
import React, { useMemo } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { withBanking } from '../withBanking';
import { withBankingActions } from '../withBankingActions';
import { useAccountTransactionsContext } from './AccountTransactionsProvider';
import { BankFeedBulkActionSlot } from './components/BankFeedBulkAction';
import { CashFlowMenuItems } from './utils';
import type { CashFlowMenuItem } from './utils';
import type { WithBankingProps } from '../withBanking';
import type { WithBankingActionsProps } from '../withBankingActions';
import type { WithAlertActionsProps } from '@/containers/Alert/withAlertActions';
import type { WithDialogActionsProps } from '@/containers/Dialog/withDialogActions';
import {
  DashboardActionsBar,
  DashboardRowsHeightButton,
  FormattedMessage as T,
  AppToaster,
  If,
  Can,
} from '@/components';
import { useAppShellContext } from '@/components/AppShell/AppContentShell/AppContentShellProvider';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import {
  getAddMoneyOutOptions,
  getAddMoneyInOptions,
} from '@/constants/cashflowOptions';
import { DialogsName } from '@/constants/dialogs';
import { DRAWERS } from '@/constants/drawers';
import { withAlertActions } from '@/containers/Alert/withAlertActions';
import { withDialogActions } from '@/containers/Dialog/withDialogActions';
import { useRefreshCashflowTransactions, useSaveSettings } from '@/hooks/query';
import { useUpdateBankAccount } from '@/hooks/query/banking';
import { useDrawerActions } from '@/hooks/state';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAbilityContext } from '@/hooks/utils';

interface AccountTransactionsActionsBarInnerProps
  extends Pick<WithDialogActionsProps, 'openDialog'>,
    Pick<WithBankingProps, 'openMatchingTransactionAside'>,
    Pick<WithBankingActionsProps, 'enableMultipleCategorization'>,
    Pick<WithAlertActionsProps, 'openAlert'> {}

/**
 * Renders the account actions and a slot for the active feed's bulk action.
 */
function AccountTransactionsActionsBarInner({
  // #withDialogActions
  openDialog,

  // #withBanking
  openMatchingTransactionAside,

  // #withBankingActions
  enableMultipleCategorization,

  // #withAlerts
  openAlert,
}: AccountTransactionsActionsBarInnerProps) {
  // Settings hook.
  const { mutateAsync: saveSettings } = useSaveSettings();

  const history = useHistory();
  const { openDrawer } = useDrawerActions();
  const {
    accountId,
    currentAccount,
    cashflowTransactionsSettings,
    isCurrentAccountLoading,
  } = useAccountTransactionsContext();
  const canCreate = useAbilityContext().can(
    CashflowAction.Create,
    AbilitySubject.Cashflow,
  );
  const canScan =
    canCreate &&
    currentAccount?.id === accountId &&
    currentAccount.active &&
    currentAccount.accountType === 'bank';
  const cashflowTansactionsTableSize =
    cashflowTransactionsSettings?.tableSize as string | undefined;

  // Refresh cashflow infinity transactions hook.
  const { refresh } = useRefreshCashflowTransactions();

  const { mutateAsync: updateBankAccount } = useUpdateBankAccount();

  // Retrieves the money in/out buttons options.
  const addMoneyInOptions = useMemo(() => getAddMoneyInOptions(), []);
  const addMoneyOutOptions = useMemo(() => getAddMoneyOutOptions(), []);

  const isFeedsActive = !!currentAccount?.isFeedsActive;
  const isFeedsPaused = !!currentAccount?.isFeedsPaused;
  const isSyncingOwner = !!currentAccount?.isSyncingOwner;

  // Handle table row size change.
  const handleTableRowSizeChange = (size: unknown) => {
    saveSettings({
      options: [
        { group: 'cashflowTransactions', key: 'tableSize', value: size },
      ],
    });
  };
  // Handle money in form
  const handleMoneyInFormTransaction = (account: CashFlowMenuItem) => {
    openDialog('money-in', {
      account_id: accountId,
      account_type: account.value,
      account_name: account.name,
    });
  };
  // Handle money out form
  const handlMoneyOutFormTransaction = (account: CashFlowMenuItem) => {
    openDialog('money-out', {
      account_id: accountId,
      account_type: account.value,
      account_name: account.name,
    });
  };
  // Handle import button click.
  const handleImportBtnClick = () => {
    history.push(`/bank-accounts/${accountId}/import`);
  };
  /** Open the statement uploader and saved scans for this account. */
  function openStatementImports() {
    openDrawer(DRAWERS.BANK_STATEMENT_IMPORT, { accountId });
  }

  const importOptions = (
    <>
      <MenuItem
        icon={<FileArrowInIcon />}
        disabled={isCurrentAccountLoading}
        text={
          canScan
            ? intl.get('banking.statement.spreadsheet')
            : intl.get('import')
        }
        onClick={handleImportBtnClick}
      />
      {canScan && (
        <MenuItem
          icon={<FileLinesIcon />}
          text={intl.get('banking.statement.scan_statement')}
          onClick={openStatementImports}
        />
      )}
    </>
  );
  // Handle bank rules click.
  const handleBankRulesClick = () => {
    history.push(`/bank-rules?accountId=${accountId}`);
  };
  // Handle reconciliation click.
  const handleReconcileClick = () => {
    history.push(`/reconcile?accountId=${accountId}`);
  };
  // Handle reconciliation history click.
  const handleReconciliationsClick = () => {
    history.push(`/bank-accounts/${accountId}/reconciliations`);
  };

  // Handles the bank account disconnect click.
  const handleDisconnectClick = () => {
    openDialog(DialogsName.DisconnectBankAccountConfirmation, {
      bankAccountId: accountId,
    });
  };
  // handles the bank update button click.
  const handleBankUpdateClick = () => {
    updateBankAccount({ bankAccountId: accountId })
      .then(() => {
        AppToaster.show({
          message: 'The transactions of the bank account has been updated.',
          intent: Intent.SUCCESS,
        });
      })
      .catch(() => {
        AppToaster.show({
          message: 'Something went wrong.',
          intent: Intent.DANGER,
        });
      });
  };
  // Handle the refresh button click.
  const handleRefreshBtnClick = () => {
    refresh();
  };

  // Handle multi select transactions for categorization or matching.
  const handleMultipleCategorizingSwitch = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    enableMultipleCategorization(event.currentTarget.checked);
  };
  // Handle resume bank feeds syncing.
  const handleResumeFeedsSyncing = () => {
    openAlert('resume-feeds-syncing-bank-accounnt', {
      bankAccountId: accountId,
    });
  };
  // Handles pause bank feeds syncing.
  const handlePauseFeedsSyncing = () => {
    openAlert('pause-feeds-syncing-bank-accounnt', {
      bankAccountId: accountId,
    });
  };
  // Handles the delete account button click.
  const handleDeleteAccountClick = () => {
    openAlert('account-delete', {
      accountId,
    });
  };

  const { hideAside } = useAppShellContext();
  const isMin1350Query = useMediaQuery('(min-width: 1350px)');

  /*
   * Shrink actions to dropdown if the aside is open and matched the media query,
   * To avoid actions overflow in small screens.
   */
  const shrinkActions = !hideAside && !isMin1350Query;

  return (
    <DashboardActionsBar>
      <NavbarGroup>
        <CashFlowMenuItems
          items={addMoneyInOptions}
          onItemSelect={handleMoneyInFormTransaction}
          text={<T id={'banking.label.add_money_in'} />}
          buttonProps={{
            icon: <ArrowDownIcon size={20} />,
          }}
        />
        <CashFlowMenuItems
          items={addMoneyOutOptions}
          onItemSelect={handlMoneyOutFormTransaction}
          text={<T id={'banking.label.add_money_out'} />}
          buttonProps={{
            icon: <ArrowUpIcon size={20} />,
          }}
        />
        <NavbarDivider />

        <If condition={!shrinkActions}>
          <Button
            className={Classes.MINIMAL}
            icon={<PrinterIcon />}
            text={<T id={'print'} />}
          />
          <Button
            className={Classes.MINIMAL}
            icon={<FileArrowOutIcon />}
            text={<T id={'export'} />}
          />
          {canScan ? (
            <Popover
              minimal
              position={Position.BOTTOM_LEFT}
              content={<Menu>{importOptions}</Menu>}
            >
              <Button
                minimal
                icon={<FileArrowInIcon />}
                endIcon={<CaretDownIcon />}
                text={<T id="import" />}
              />
            </Popover>
          ) : (
            <Button
              minimal
              icon={<FileArrowInIcon />}
              text={<T id="import" />}
              disabled={isCurrentAccountLoading}
              onClick={handleImportBtnClick}
            />
          )}
          <NavbarDivider />
        </If>

        <DashboardRowsHeightButton
          initialValue={cashflowTansactionsTableSize}
          onChange={handleTableRowSizeChange}
        />
        <NavbarDivider />

        <If condition={isSyncingOwner}>
          <Tooltip
            content={
              isFeedsActive
                ? isFeedsPaused
                  ? 'The bank syncing is paused'
                  : 'The bank syncing is active'
                : 'The bank syncing is disconnected'
            }
            minimal={true}
            position={Position.BOTTOM}
          >
            <Button
              className={Classes.MINIMAL}
              icon={<RssIcon />}
              intent={
                isFeedsActive
                  ? isFeedsPaused
                    ? Intent.WARNING
                    : Intent.SUCCESS
                  : Intent.DANGER
              }
            />
          </Tooltip>
        </If>

        <If condition={shrinkActions}>
          <NavbarDivider />
          <Popover
            minimal={true}
            interactionKind={PopoverInteractionKind.CLICK}
            position={Position.BOTTOM_LEFT}
            modifiers={{
              offset: { options: { offset: [0, 4] } },
            }}
            content={
              <Menu>
                <MenuItem icon={<PrinterIcon />} text={<T id={'print'} />} />
                <MenuItem
                  icon={<FileArrowOutIcon />}
                  text={<T id={'export'} />}
                />
                {importOptions}
              </Menu>
            }
          >
            <Button icon={<DotsThreeIcon />} minimal={true} />
          </Popover>
        </If>

        <BankFeedBulkActionSlot />
      </NavbarGroup>

      <NavbarGroup align={Alignment.RIGHT}>
        {openMatchingTransactionAside && (
          <Tooltip
            content={
              'Enables to categorize or matching multiple bank transactions into one transaction.'
            }
            position={Position.BOTTOM}
            minimal
          >
            <Switch
              label={'Multi Select'}
              inline
              onChange={handleMultipleCategorizingSwitch}
            />
          </Tooltip>
        )}
        <NavbarDivider />
        <Popover
          minimal={true}
          interactionKind={PopoverInteractionKind.CLICK}
          position={Position.BOTTOM_RIGHT}
          modifiers={{
            offset: { options: { offset: [0, 4] } },
          }}
          content={
            <Menu>
              <If condition={isSyncingOwner && isFeedsActive}>
                <MenuItem
                  icon={<ArrowsCwIcon />}
                  onClick={handleBankUpdateClick}
                  text={'Update'}
                />
                <MenuDivider />
              </If>

              <If condition={isSyncingOwner && isFeedsActive && !isFeedsPaused}>
                <MenuItem
                  icon={<PauseIcon />}
                  onClick={handlePauseFeedsSyncing}
                  text={'Pause bank feeds'}
                />
                <MenuDivider />
              </If>

              <If condition={isSyncingOwner && isFeedsActive && isFeedsPaused}>
                <MenuItem
                  icon={<PlayIcon />}
                  onClick={handleResumeFeedsSyncing}
                  text={'Resume bank feeds'}
                />
                <MenuDivider />
              </If>

              {currentAccount?.accountType === 'bank' && (
                <Can I={CashflowAction.Reconcile} a={AbilitySubject.Cashflow}>
                  <MenuItem
                    icon={<ListChecklistIcon />}
                    onClick={handleReconcileClick}
                    text={intl.get('banking.reconciliation.action')}
                  />
                  <MenuItem
                    icon={<ClockIcon />}
                    onClick={handleReconciliationsClick}
                    text={intl.get('banking.reconciliation.history')}
                  />
                </Can>
              )}
              <MenuItem
                icon={<GitBranchIcon />}
                onClick={handleBankRulesClick}
                text={'Bank rules'}
              />
              <MenuDivider />
              <If condition={isSyncingOwner && isFeedsActive}>
                <MenuItem
                  icon={<LinkSlashIcon />}
                  intent={Intent.DANGER}
                  onClick={handleDisconnectClick}
                  text={'Disconnect'}
                />
              </If>
              <MenuItem
                icon={<TrashIcon />}
                intent={Intent.DANGER}
                onClick={handleDeleteAccountClick}
                text={'Delete'}
              />
            </Menu>
          }
        >
          <Button icon={<GearIcon />} minimal={true} />
        </Popover>
        <NavbarDivider />
        <Button
          className={Classes.MINIMAL}
          icon={<ArrowsCwIcon size={14} />}
          onClick={handleRefreshBtnClick}
        />
      </NavbarGroup>
    </DashboardActionsBar>
  );
}

export const AccountTransactionsActionsBar = FF.pipe(
  AccountTransactionsActionsBarInner,
  withBankingActions,
  withBanking(
    /**
     * Tracks the separate multi-select categorization panel.
     */
    ({ openMatchingTransactionAside }) => ({ openMatchingTransactionAside }),
  ),
  withAlertActions,
  withDialogActions,
);
