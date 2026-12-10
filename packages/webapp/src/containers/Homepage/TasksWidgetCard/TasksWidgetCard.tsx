import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import cardStyles from '../DashboardWidgetCard/DashboardWidgetCard.module.css';
import { useHomepageVisibility } from '../HomepageProvider';
import { DashboardTask, type Task } from './DashboardTask';
import styles from './TasksWidgetCard.module.css';
import { Icon } from '@/components/Icon';

interface TaskConfig extends Pick<Task, 'to' | 'isOverdue'> {
  labelKey: string;
  count: number;
  actionLabelKey?: string;
  reviewLabelKey?: string;
  account?: { nameKey: string; number: string };
}

interface TasksWidgetCardProps {
  groups: readonly { titleKey: string; tasks: readonly TaskConfig[] }[];
}

const taskActions = [
  { labelKey: 'homepage.tasks.view_bank_accounts', to: '/cashflow-accounts' },
  { labelKey: 'homepage.tasks.view_invoices', to: '/invoices' },
  { labelKey: 'homepage.tasks.view_bills', to: '/bills' },
  { labelKey: 'homepage.tasks.view_expenses', to: '/expenses' },
];

export function TasksWidgetCard({ groups }: TasksWidgetCardProps) {
  const { showSensitiveData } = useHomepageVisibility();
  const history = useHistory();
  const title = intl.get('homepage.tasks.title');
  const actionsLabel = intl.get('homepage.widget_actions', { title });
  const actions = taskActions.map(({ labelKey, to }) => ({
    label: intl.get(labelKey),
    to,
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
      <div className={styles.groups}>
        {groups.map(({ titleKey, tasks }) => (
          <section className={styles.group} key={titleKey}>
            <h3 className={styles.groupTitle}>{intl.get(titleKey)}</h3>
            <ul className={styles.tasks}>
              {tasks.map((task) => (
                <DashboardTask
                  key={task.to}
                  task={{
                    label: intl.get(task.labelKey, {
                      visibility: showSensitiveData ? 'shown' : 'hidden',
                      count: task.count,
                    }),
                    action:
                      task.actionLabelKey && task.reviewLabelKey
                        ? {
                            label: intl.get(task.actionLabelKey),
                            ariaLabel: intl.get(task.reviewLabelKey),
                          }
                        : undefined,
                    account: task.account
                      ? {
                          name: intl.get(task.account.nameKey),
                          number: task.account.number,
                        }
                      : undefined,
                    to: task.to,
                    isOverdue: task.isOverdue,
                  }}
                  showSensitiveData={showSensitiveData}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </DashboardWidgetCard>
  );
}
