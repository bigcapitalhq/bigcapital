import { Menu, MenuItem } from '@blueprintjs/core';
import { ArrowArcRightIcon } from '@blueprintjs/icons/next';
import React from 'react';
import type { ExcludedTransactionRow } from './_utils';
import { safeCallback } from '@/utils';

interface ActionsMenuProps {
  row: { original: ExcludedTransactionRow };
  payload: { onRestore: (transaction: ExcludedTransactionRow) => void };
}

export function ActionsMenu({
  payload: { onRestore },
  row: { original },
}: ActionsMenuProps) {
  return (
    <Menu>
      <MenuItem
        text={'Restore'}
        icon={<ArrowArcRightIcon />}
        onClick={safeCallback(onRestore, original)}
      />
    </Menu>
  );
}
