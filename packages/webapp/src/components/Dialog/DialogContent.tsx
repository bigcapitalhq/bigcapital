// @ts-nocheck
import { Classes } from '@blueprintjs/core';
import classNames from 'classnames';
import React from 'react';
import { ContentLoading } from '@/components/Loading';

export function DialogContent(props) {
  const { isLoading, children } = props;

  const loadingContent = (
    <div className={classNames(Classes.DIALOG_BODY, 'is-loading')}>
      <ContentLoading />
    </div>
  );
  return isLoading ? loadingContent : children;
}
