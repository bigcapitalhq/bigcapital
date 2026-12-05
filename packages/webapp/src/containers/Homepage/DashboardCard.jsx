import { Button, Menu, MenuItem, Popover, Position } from '@blueprintjs/core';
import classNames from 'classnames';
import { useId } from 'react';
import { useHistory } from 'react-router-dom';
import styles from './DashboardCard.module.css';
import { Icon } from '@/components/Icon';

function DashboardCardActions({ title, actions }) {
  const history = useHistory();

  return (
    <div className={styles.actions}>
      <Popover
        minimal
        position={Position.BOTTOM_RIGHT}
        content={
          <Menu aria-label={`${title} actions`}>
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
          className={styles.actionButton}
          aria-label={`${title} actions`}
          icon={<Icon icon="more-h-16" iconSize={16} aria-hidden />}
        />
      </Popover>
    </div>
  );
}

export function DashboardCard({
  title,
  titleAccessory,
  subtitle,
  actions,
  className,
  children,
}) {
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
      <DashboardCardActions actions={actions} title={title} />
      {children}
    </section>
  );
}
