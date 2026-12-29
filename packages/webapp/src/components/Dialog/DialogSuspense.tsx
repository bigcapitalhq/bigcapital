// @ts-nocheck
import { Classes } from '@blueprintjs/core';
import React, { Suspense } from 'react';
import { ContentLoading } from '@/components/Loading';

function LoadingContent() {
  return (
    <div className={Classes.DIALOG_BODY}>
      <ContentLoading />
    </div>
  );
}

interface DialogSuspenseProps {
  children?: React.ReactNode;
  testId?: string;
}

export function DialogSuspense({ children, testId }: DialogSuspenseProps) {
  return (
    <Suspense fallback={<LoadingContent />}>
      <div className={'dialog__suspense-wrapper'} data-testId={testId}>
        {children}
      </div>
    </Suspense>
  );
}
