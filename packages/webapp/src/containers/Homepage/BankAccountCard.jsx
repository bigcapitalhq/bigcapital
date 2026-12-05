import { Button, Tooltip } from '@blueprintjs/core';
import { useHistory } from 'react-router-dom';
import styles from './BankAccountCard.module.css';
import { DashboardCard } from './DashboardCard';
import cardStyles from './DashboardCard.module.css';
import { DashboardMoney, HiddenDashboardValue } from './DashboardSensitiveData';

const reconciliationRoute = '/reconcile';
const accountActions = [
  { label: 'View bank accounts', to: '/cashflow-accounts' },
  { label: 'Reconcile transactions', to: reconciliationRoute },
];

export function BankAccountCard({ account, showSensitiveData }) {
  const history = useHistory();
  const reconcileLabel = showSensitiveData
    ? `Reconcile ${account.unreconciledCount} transactions`
    : 'Reconcile transactions';

  return (
    <DashboardCard
      title={account.name}
      subtitle={showSensitiveData ? account.number : <HiddenDashboardValue />}
      titleAccessory={
        account.isConnected ? (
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
    >
      <dl className={styles.balances}>
        <div className={cardStyles.metric}>
          <dt>Statement balance ({account.statementDate})</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={account.statementBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
        <div className={cardStyles.metric}>
          <dt>Book balance ({account.statementDate})</dt>
          <dd className={cardStyles.amount}>
            <DashboardMoney
              amount={account.bookBalance}
              visible={showSensitiveData}
            />
          </dd>
        </div>
      </dl>
      <dl className={styles.difference}>
        <dt>Balance difference</dt>
        <dd>
          <DashboardMoney
            amount={account.difference}
            visible={showSensitiveData}
          />
        </dd>
      </dl>
      <Button
        className={styles.reconcileButton}
        variant="minimal"
        size="small"
        text={reconcileLabel}
        onClick={() => history.push(reconciliationRoute)}
      />
    </DashboardCard>
  );
}
