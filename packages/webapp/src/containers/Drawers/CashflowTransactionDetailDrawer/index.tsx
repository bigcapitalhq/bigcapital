import * as FF from 'fp-ts/function';
import React from 'react';
import { Drawer, DrawerSuspense } from '@/components';
import { DRAWERS } from '@/constants/drawers';
import { BankUpdateDrawer } from '@/containers/Banking/BankUpdate/BankUpdateDrawer';
import { withDrawers, WithDrawersProps } from '@/containers/Drawer/withDrawers';

const CashFlowTransactionDrawerContent = React.lazy(() =>
  import('./CashflowTransactionDrawerContent').then((m) => ({
    default: m.CashflowTransactionDrawerContent,
  })),
);

interface CashflowTransactionDetailDrawerProps extends WithDrawersProps {
  name: string;
}

/**
 * Cash flow transaction drawer
 */
function CashflowTransactionDetailDrawer({
  name,
  // #withDrawer
  isOpen,
  payload,
}: CashflowTransactionDetailDrawerProps) {
  const referenceId = payload?.referenceId as number | undefined;

  return (
    <>
      <BankUpdateDrawer name={DRAWERS.BANK_UPDATE} />
      <Drawer
        isOpen={isOpen}
        name={name}
        size={'65%'}
        style={{ minWidth: '700px', maxWidth: '900px' }}
      >
        <DrawerSuspense>
          <CashFlowTransactionDrawerContent referenceId={referenceId} />
        </DrawerSuspense>
      </Drawer>
    </>
  );
}

export const index = FF.pipe(CashflowTransactionDetailDrawer, withDrawers());
