import classNames from 'classnames';
import { Link } from 'react-router-dom';
import { DashboardCard } from './DashboardCard';
import { HiddenDashboardValue } from './DashboardSensitiveData';
import styles from './TasksCard.module.css';

const taskActions = [
  { label: 'View bank accounts', to: '/cashflow-accounts' },
  { label: 'View invoices', to: '/invoices' },
  { label: 'View bills', to: '/bills' },
  { label: 'View expenses', to: '/expenses' },
];

function DashboardTask({ task, showSensitiveData }) {
  const count = showSensitiveData ? `${task.count} ` : '';
  const label = `${task.action} ${count}${task.subject}`;

  return (
    <li
      className={classNames(styles.task, {
        [styles.overdue]: task.isOverdue,
      })}
    >
      <div>
        {task.actionLabel ? (
          <span>{label}</span>
        ) : (
          <Link to={task.to}>{label}</Link>
        )}
        {task.account ? (
          <p className={styles.description}>
            {task.account.name}
            {' · '}
            {showSensitiveData ? task.account.number : <HiddenDashboardValue />}
          </p>
        ) : null}
      </div>
      {task.actionLabel ? (
        <Link
          className={styles.review}
          to={task.to}
          aria-label={`${task.actionLabel} overdue invoices`}
        >
          <span aria-hidden="true">✦</span>
          {task.actionLabel}
        </Link>
      ) : null}
    </li>
  );
}

export function TasksCard({ groups, showSensitiveData }) {
  return (
    <DashboardCard className={styles.card} title="Tasks" actions={taskActions}>
      <div className={styles.groups}>
        {groups.map(({ title, tasks }) => (
          <section className={styles.group} key={title}>
            <h3 className={styles.groupTitle}>{title}</h3>
            <ul className={styles.tasks}>
              {tasks.map((task) => (
                <DashboardTask
                  key={task.to}
                  task={task}
                  showSensitiveData={showSensitiveData}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </DashboardCard>
  );
}
