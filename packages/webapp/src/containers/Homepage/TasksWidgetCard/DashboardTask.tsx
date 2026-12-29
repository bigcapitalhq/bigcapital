import classNames from 'classnames';
import { Link } from 'react-router-dom';
import { HiddenDashboardValue } from '../DashboardSensitiveData';
import styles from './TasksWidgetCard.module.css';

export interface Task {
  label: string;
  to: string;
  isOverdue?: boolean;
  action?: { label: string; ariaLabel: string };
  account?: { name: string; number: string };
}

interface DashboardTaskProps {
  task: Task;
  showSensitiveData: boolean;
}

export function DashboardTask({ task, showSensitiveData }: DashboardTaskProps) {
  return (
    <li
      className={classNames(styles.task, {
        [styles.overdue]: task.isOverdue,
      })}
    >
      <div>
        {task.action ? (
          <span>{task.label}</span>
        ) : (
          <Link to={task.to}>{task.label}</Link>
        )}
        {task.account ? (
          <p className={styles.description}>
            {task.account.name}
            {' · '}
            {showSensitiveData ? task.account.number : <HiddenDashboardValue />}
          </p>
        ) : null}
      </div>
      {task.action ? (
        <Link
          className={styles.review}
          to={task.to}
          aria-label={task.action.ariaLabel}
        >
          <span aria-hidden="true">✦</span>
          {task.action.label}
        </Link>
      ) : null}
    </li>
  );
}
