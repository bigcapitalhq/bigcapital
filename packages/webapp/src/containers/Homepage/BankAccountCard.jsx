import { Button, Label, MenuItem, Tooltip } from '@blueprintjs/core';
import { Select } from '@blueprintjs/select';
import { useId } from 'react';
import { useHistory } from 'react-router-dom';
import styles from './BankAccountCard.module.css';
import { DashboardCard } from './DashboardCard';
import cardStyles from './DashboardCard.module.css';
import { formatDashboardAmount } from './dashboardFormat';
import { DashboardMoney, HiddenDashboardValue } from './DashboardSensitiveData';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';

function BankAccountPicker({
  account,
  bankAccounts,
  onSelect,
  showSensitiveData,
}) {
  const selectId = useId();

  return (
    <div className={styles.accountPicker}>
      <Label htmlFor={selectId}>Bank account</Label>
      <Select
        fill
        items={bankAccounts}
        initialActiveItem={account}
        itemPredicate={(query, option) => {
          const search = query.trim().toLowerCase();
          return (
            option.name.toLowerCase().includes(search) ||
            (showSensitiveData && option.code?.toLowerCase().includes(search))
          );
        }}
        itemRenderer={(
          option,
          { handleClick, handleFocus, id, modifiers, ref },
        ) => (
          <MenuItem
            key={option.id}
            id={id}
            ref={ref}
            roleStructure="listoption"
            active={modifiers.active}
            selected={option.id === account.id}
            text={option.name}
            label={showSensitiveData ? option.code : undefined}
            onClick={handleClick}
            onFocus={handleFocus}
          />
        )}
        noResults={<MenuItem disabled text="No matching bank accounts" />}
        menuProps={{
          'aria-label': 'Bank accounts',
          className: styles.accountMenu,
        }}
        inputProps={{ 'aria-label': 'Search bank accounts' }}
        placeholder="Search bank accounts"
        popoverProps={{
          minimal: true,
          matchTargetWidth: true,
          captureDismiss: true,
        }}
        onItemSelect={onSelect}
      >
        <Button
          id={selectId}
          type="button"
          autoFocus
          fill
          alignText="start"
          endIcon="caret-down"
          text={account.name}
        />
      </Select>
    </div>
  );
}

export function BankAccountCard({
  account,
  bankAccounts,
  onAccountChange,
  showSensitiveData,
}) {
  const history = useHistory();
  const ability = useAbilityContext();
  const reconciliationRoute = `/reconcile?accountId=${account.id}`;
  const canReconcile =
    account.isReconciliationSupported &&
    ability.can(CashflowAction.Reconcile, AbilitySubject.Cashflow);
  const accountActions = [
    {
      label: 'View account transactions',
      to: `/cashflow-accounts/${account.id}/transactions`,
    },
  ];

  if (canReconcile) {
    accountActions.push({
      label: 'Reconcile transactions',
      to: reconciliationRoute,
    });
  }

  const difference =
    account.bankBalance == null || account.amount == null
      ? null
      : account.bankBalance - account.amount;
  const formatBalance = (amount) =>
    amount == null ? '—' : formatDashboardAmount(amount, account.currencyCode);

  return (
    <DashboardCard
      title={account.name}
      subtitle={showSensitiveData ? account.code : <HiddenDashboardValue />}
      titleAccessory={
        account.isFeedsActive ? (
          <Tooltip
            className={styles.connectionTooltip}
            content="Bank Account Connected"
            placement="top"
          >
            <span
              className={styles.connected}
              role="img"
              aria-label="Connected"
            />
          </Tooltip>
        ) : null
      }
      actions={accountActions}
      actionPopover={
        onAccountChange && bankAccounts.length > 1
          ? {
              label: 'Change bank account',
              renderContent: (close) => (
                <BankAccountPicker
                  account={account}
                  bankAccounts={bankAccounts}
                  showSensitiveData={showSensitiveData}
                  onSelect={(option) => {
                    if (option.id !== account.id) onAccountChange(option.id);
                    close();
                  }}
                />
              ),
            }
          : undefined
      }
    >
      <dl className={styles.balances}>
        <div className={cardStyles.metric}>
          <dt>Bank balance</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={account.bankBalance}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
        <div className={cardStyles.metric}>
          <dt>Book balance</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={account.amount}
              format={formatBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
      </dl>
      <dl className={styles.difference}>
        <dt>Balance difference</dt>
        <dd>
          <DashboardMoney
            amount={difference}
            format={formatBalance}
            visible={showSensitiveData}
          />
        </dd>
      </dl>
      {canReconcile && (
        <Button
          className={styles.reconcileButton}
          variant="minimal"
          size="small"
          text="Reconcile transactions"
          onClick={() => history.push(reconciliationRoute)}
        />
      )}
    </DashboardCard>
  );
}
