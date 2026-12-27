import {
  Button,
  Classes,
  MenuItem,
  Menu,
  Popover,
  PopoverInteractionKind,
  Position,
  Divider,
} from '@blueprintjs/core';
import { CaretDownIcon, TableIcon } from '@blueprintjs/icons/next';
import classNames from 'classnames';
import React from 'react';
import { FormattedMessage as T } from '@/components';

export interface DashboardViewItem {
  slug: string;
  name?: React.ReactNode;
  [key: string]: unknown;
}

/**
 * Dashboard action views list.
 */
export function DashboardActionViewsList({
  resourceName,
  allMenuItem = false,
  allMenuItemText,
  views = [],
  onChange,
}: {
  resourceName: string;
  allMenuItem?: boolean;
  allMenuItemText?: React.ReactNode;
  views: any;
  onChange?: (view: any) => void;
}) {
  const handleClickViewItem = (view: any) => {
    onChange && onChange(view);
  };

  const viewsMenuItems = (views as DashboardViewItem[]).map((view) => (
    <MenuItem
      key={view.slug}
      onClick={() => handleClickViewItem(view)}
      text={view.name}
    />
  ));

  const handleAllTabClick = () => {
    handleClickViewItem(null);
  };

  const content = (
    <Menu>
      {allMenuItem && (
        <>
          <MenuItem
            onClick={handleAllTabClick}
            text={allMenuItemText || 'All'}
          />
          <Divider />
        </>
      )}
      {viewsMenuItems}
    </Menu>
  );

  return (
    <Popover
      content={content}
      minimal={true}
      interactionKind={PopoverInteractionKind.CLICK}
      position={Position.BOTTOM_LEFT}
    >
      <Button
        className={classNames(Classes.MINIMAL, 'button--table-views')}
        icon={<TableIcon />}
        text={<T id={'table_views'} />}
        endIcon={<CaretDownIcon />}
      />
    </Popover>
  );
}
