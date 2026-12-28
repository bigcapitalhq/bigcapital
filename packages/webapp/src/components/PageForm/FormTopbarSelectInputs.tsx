// @ts-nocheck
import { Button } from '@blueprintjs/core';
import { BuildingsIcon, StoreIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';

export function FormWarehouseSelectButton({ text }) {
  return (
    <Button
      text={intl.get('page_form.warehouse_button.label', { text })}
      minimal={true}
      small={true}
      icon={<StoreIcon />}
    />
  );
}

export function FormBranchSelectButton({ text }) {
  return (
    <Button
      text={intl.get('page_form.branch_button.label', { text })}
      minimal={true}
      small={true}
      icon={<BuildingsIcon />}
    />
  );
}
