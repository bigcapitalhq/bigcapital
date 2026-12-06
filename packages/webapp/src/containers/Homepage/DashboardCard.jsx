import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import classNames from 'classnames';
import { useId, useState } from 'react';
import { useHistory } from 'react-router-dom';
import styles from './DashboardCard.module.css';
import { Icon } from '@/components/Icon';

function DashboardCardActions({ title, actions, actionPopover }) {
  const history = useHistory();
  const [openContent, setOpenContent] = useState(null);
  const isActionOpen = openContent === 'action' && actionPopover != null;

  return (
    <div className={styles.actions}>
      <Popover
        minimal
        placement="bottom-end"
        popupKind={isActionOpen ? PopupKind.DIALOG : PopupKind.MENU}
        isOpen={openContent != null}
        onInteraction={(isOpen) => setOpenContent(isOpen ? 'menu' : null)}
        shouldReturnFocusOnClose
        content={
          isActionOpen ? (
            <div role="dialog" aria-label={actionPopover.label}>
              {actionPopover.renderContent(() => setOpenContent(null))}
            </div>
          ) : (
            <Menu aria-label={`${title} actions`}>
              {actions.map(({ label, to }) => (
                <MenuItem
                  key={to}
                  text={label}
                  tagName="button"
                  onClick={() => history.push(to)}
                />
              ))}
              {actionPopover && (
                <MenuItem
                  tagName="button"
                  text={actionPopover.label}
                  shouldDismissPopover={false}
                  onClick={() => setOpenContent('action')}
                />
              )}
            </Menu>
          )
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
  actionPopover,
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
      {actions?.length || actionPopover ? (
        <DashboardCardActions
          actions={actions ?? []}
          actionPopover={actionPopover}
          title={title}
        />
      ) : null}
      {children}
    </section>
  );
}
