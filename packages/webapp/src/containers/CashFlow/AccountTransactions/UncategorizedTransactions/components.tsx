import { Menu, MenuItem, MenuDivider } from '@blueprintjs/core';
import { CircleSlashIcon, FileLinesIcon } from '@blueprintjs/icons/next';
import React from 'react';
import type { UncategorizedTransactionRow } from './hooks';
import { safeCallback } from '@/utils';

interface ActionsMenuProps {
  row: { original: UncategorizedTransactionRow };
  payload: {
    onCategorize: (transaction: UncategorizedTransactionRow) => void;
    onExclude: (transaction: UncategorizedTransactionRow) => void;
  };
}

export function ActionsMenu({
  payload: { onCategorize, onExclude },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        icon={<FileLinesIcon />}
        text={'Categorize'}
        onClick={safeCallback(onCategorize, original)}
      />
      <MenuDivider />
      <MenuItem
        text={'Exclude'}
        onClick={safeCallback(onExclude, original)}
        icon={<CircleSlashIcon />}
      />
    </Menu>
  );
}
