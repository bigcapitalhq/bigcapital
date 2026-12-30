import { Button, Intent, Tag } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import type { MouseEvent } from 'react';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import { useDrawerActions } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils';

/** Open the same review from an interactive register tag or the transaction details. */
export function BankUpdateButton({
  id,
  badge = false,
}: {
  id: number;
  badge?: boolean;
}) {
  const { closeDrawer, openDrawer } = useDrawerActions();
  if (!useAbilityContext().can(CashflowAction.View, AbilitySubject.Cashflow))
    return null;

  /** Avoid opening the ledger detail drawer underneath the review. */
  function showReview(event: MouseEvent<HTMLElement>) {
    event.stopPropagation();
    if (!badge) closeDrawer(DRAWERS.CASHFLOW_TRNASACTION_DETAILS);
    openDrawer(DRAWERS.BANK_UPDATE, { id });
  }

  if (badge) {
    return (
      <Tag
        data-testId="bank-update-badge"
        interactive
        intent={Intent.WARNING}
        aria-haspopup="dialog"
        onClick={showReview}
      >
        {intl.get('banking.update.badge')}
      </Tag>
    );
  }

  return (
    <Button
      data-testId="bank-update-view"
      minimal
      intent={Intent.PRIMARY}
      onClick={showReview}
    >
      {intl.get('banking.update.view')}
    </Button>
  );
}
