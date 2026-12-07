import { Button, Menu, MenuItem, Popover, PopupKind } from '@blueprintjs/core';
import { useState, type ReactNode } from 'react';
import { useHistory } from 'react-router-dom';
import styles from './DashboardWidgetCard.module.css';
import { Icon } from '@/components/Icon';

interface DashboardWidgetCardActionsPopoverProps {
  label: string;
  actions: readonly { label: string; to: string }[];
  actionPopover?: {
    label: string;
    renderContent: (close: () => void) => ReactNode;
  };
}

export function DashboardWidgetCardActionsPopover({
  label,
  actions,
  actionPopover,
}: DashboardWidgetCardActionsPopoverProps) {
  const history = useHistory();
  const [openContent, setOpenContent] = useState<'menu' | 'action' | null>(
    null,
  );
  const isActionOpen = openContent === 'action' && actionPopover != null;

  return (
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
          <Menu aria-label={label}>
            {actions.map(({ label: actionLabel, to }) => (
              <MenuItem
                key={to}
                text={actionLabel}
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
        aria-label={label}
        icon={<Icon icon="more-h-16" iconSize={16} aria-hidden />}
      />
    </Popover>
  );
}
