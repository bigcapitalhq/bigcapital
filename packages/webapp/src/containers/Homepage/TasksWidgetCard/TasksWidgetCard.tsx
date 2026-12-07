import intl from 'react-intl-universal';
import { DashboardWidgetCard } from '../DashboardWidgetCard/DashboardWidgetCard';
import { DashboardWidgetCardActionsPopover } from '../DashboardWidgetCard/DashboardWidgetCardActionsPopover';
import { useHomepageVisibility } from '../HomepageProvider';
import { DashboardTask, type Task } from './DashboardTask';
import styles from './TasksWidgetCard.module.css';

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
  const title = intl.get('homepage.tasks.title');

  return (
    <DashboardWidgetCard
      className={styles.card}
      title={title}
      actions={
        <DashboardWidgetCardActionsPopover
          label={intl.get('homepage.widget_actions', { title })}
          actions={taskActions.map(({ labelKey, to }) => ({
            label: intl.get(labelKey),
            to,
          }))}
        />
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
