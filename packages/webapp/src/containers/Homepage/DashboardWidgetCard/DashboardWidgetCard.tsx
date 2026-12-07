import classNames from 'classnames';
import { useId, type ReactNode } from 'react';
import styles from './DashboardWidgetCard.module.css';

interface DashboardWidgetCardProps {
  title: string;
  titleAccessory?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children?: ReactNode;
}

export function DashboardWidgetCard({
  title,
  titleAccessory,
  subtitle,
  actions,
  className,
  children,
}: DashboardWidgetCardProps) {
  const titleId = useId();

  return (
    <section
      className={classNames(styles.card, className)}
      aria-labelledby={titleId}
    >
      <header className={styles.header}>
        <h2 className={styles.title} id={titleId}>
          {title}
          {titleAccessory}
        </h2>
        {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      </header>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
      {children}
    </section>
  );
}
