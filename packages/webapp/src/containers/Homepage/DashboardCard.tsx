import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import classNames from 'classnames';
import { useId, useState, type ReactNode } from 'react';
import { useHistory } from 'react-router-dom';
import styles from './DashboardCard.module.css';
import { Icon } from '@/components/Icon';

interface DashboardCardAction {
  label: string;
  to: string;
}

interface DashboardCardProps {
  title: string;
  titleAccessory?: ReactNode;
  subtitle?: ReactNode;
  actions?: readonly DashboardCardAction[];
  actionPopover?: {
    label: string;
    renderContent: (close: () => void) => ReactNode;
  };
  className?: string;
  children?: ReactNode;
}

interface DashboardCardActionsProps
  extends Pick<DashboardCardProps, 'title' | 'actionPopover'> {
  actions: readonly DashboardCardAction[];
}

function DashboardCardActions({
  title,
  actions,
  actionPopover,
}: DashboardCardActionsProps) {
  const history = useHistory();
  const [openContent, setOpenContent] = useState<'menu' | 'action' | null>(
    null,
  );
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
}: DashboardCardProps) {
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
