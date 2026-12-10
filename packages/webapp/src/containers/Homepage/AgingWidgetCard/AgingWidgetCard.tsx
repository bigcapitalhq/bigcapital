import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { createWholeDollarFormatter } from '../dashboardFormat';
import { DashboardMoney } from '../DashboardSensitiveData';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { useHomepageVisibility } from '../HomepageProvider';
import { AgingChart, type AgingBucket } from './AgingChart';
import styles from './AgingWidgetCard.module.css';
import { useAppIntlContext } from '@/components/AppIntlProvider';
import { Icon } from '@/components/Icon';

interface AgingWidgetCardProps {
  balance: {
    agingTitleKey: string;
    agingReport: string;
    total: number;
    overdue: number;
    buckets: readonly (Omit<AgingBucket, 'label'> & { labelKey: string })[];
  };
}

export function AgingWidgetCard({ balance }: AgingWidgetCardProps) {
  const { showSensitiveData } = useHomepageVisibility();
  const { currentLocale } = useAppIntlContext();
  const history = useHistory();
  const formatWholeDollars = createWholeDollarFormatter(currentLocale);
  const title = intl.get(balance.agingTitleKey);
  const actionsLabel = intl.get('homepage.widget_actions', { title });
  const actions = [
    { label: intl.get('homepage.aging.view_summary'), to: balance.agingReport },
  ];
  const buckets = balance.buckets.map((bucket) => ({
    ...bucket,
    label: intl.get(bucket.labelKey),
  }));

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      actions={
        <Popover
          minimal
          placement="bottom-end"
          popupKind={PopupKind.MENU}
          shouldReturnFocusOnClose
          content={
            <Menu aria-label={actionsLabel}>
              {actions.map(({ label, to }) => (
                <MenuItem
                  key={to}
                  text={label}
                  tagName="button"
                  onClick={() => history.push(to)}
                />
              ))}
            </Menu>
          }
        >
          <Button
            minimal
            small
            className={cardStyles.actionButton}
            aria-label={actionsLabel}
            icon={<Icon icon="more-h-16" iconSize={16} aria-hidden />}
          />
        </Popover>
      }
    >
      <div className={styles.totals}>
        <span className={styles.total}>
          <DashboardMoney amount={balance.total} visible={showSensitiveData} />
        </span>
        <span className={styles.overdue}>
          <DashboardMoney
            amount={balance.overdue}
            visible={showSensitiveData}
            format={formatWholeDollars}
          />{' '}
          {intl.get('homepage.balance.overdue_status')}
        </span>
      </div>
      <div className={styles.columnLabels}>
        <span>{intl.get('homepage.aging.days_overdue')}</span>
        <span>{intl.get('balance')}</span>
      </div>
      <div className={styles.breakdown}>
        <ul className={styles.rows}>
          {buckets.map(({ label, labelKey, amount }) => (
            <li className={styles.row} key={labelKey}>
              <span>{label}</span>
              <span className={styles.rowAmount}>
                <DashboardMoney
                  amount={amount}
                  visible={showSensitiveData}
                  format={formatWholeDollars}
                />
              </span>
            </li>
          ))}
        </ul>
        {showSensitiveData ? <AgingChart buckets={buckets} /> : null}
      </div>
    </DashboardWidgetCard>
  );
}
