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
import classNames from 'classnames';
import React from 'react';
import { FormattedMessage as T, Icon } from '@/components';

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
  viewIcons,
  onChange,
}: {
  resourceName: string;
  allMenuItem?: boolean;
  allMenuItemText?: React.ReactNode;
  views: any;
  viewIcons?: Record<string, string>;
  onChange?: (view: any) => void;
}) {
  const handleClickViewItem = (view: any) => {
    onChange && onChange(view);
  };

  const viewsMenuItems = (views as DashboardViewItem[]).map((view) => (
    <MenuItem
      key={view.slug}
      icon={viewIcons && <Icon icon={viewIcons[view.slug] ?? 'filter-16'} />}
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
            icon={viewIcons && <Icon icon="table-16" />}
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
        icon={<Icon icon="table-16" iconSize={16} />}
        text={<T id={'table_views'} />}
        rightIcon={'caret-down'}
      />
    </Popover>
  );
}
