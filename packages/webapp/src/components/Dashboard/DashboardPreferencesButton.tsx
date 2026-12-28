import { Button, Menu, Popover } from '@blueprintjs/core';
import { GearIcon } from '@blueprintjs/icons/next';
import type { ReactNode } from 'react';

interface DashboardPreferencesButtonProps {
  'aria-label': string;
  children: ReactNode;
}

/**
 * Opens the menu supplied by the page from a gear button in the toolbar.
 */
export function DashboardPreferencesButton({
  'aria-label': ariaLabel,
  children,
}: DashboardPreferencesButtonProps) {
  return (
    <Popover
      minimal
      placement="bottom-end"
      modifiers={{ offset: { options: { offset: [0, 4] } } }}
      content={<Menu>{children}</Menu>}
    >
      <Button
        minimal
        icon={<GearIcon />}
        aria-label={ariaLabel}
        aria-haspopup="menu"
      />
    </Popover>
  );
}
