import { useIsMutating } from '@tanstack/react-query';
import { lazy, useEffect } from 'react';
import intl from 'react-intl-universal';
import { useLocation } from 'react-router-dom';
import type { WithDrawersProps } from '@/containers/Drawer/withDrawers';
import { Drawer, DrawerSuspense } from '@/components';
import { withDrawers } from '@/containers/Drawer/withDrawers';
import { BANK_UPDATE } from '@/hooks/query/banking/query-keys';
import { useAuthOrganizationId } from '@/hooks/state/authentication';
import { closeDrawer } from '@/store/dashboard/dashboard.actions';
import { useAppDispatch } from '@/store/hooks';

const Review = lazy(
  /** Load the comparison and categorization fields when an update is opened. */
  () =>
    import('./BankUpdateReview').then(
      /** Adapt the named review for React.lazy. */
      (module) => ({ default: module.BankUpdateReview }),
    ),
);

/** Keep the review available anywhere a cashflow transaction can be inspected. */
function BankUpdateDrawerRoot({
  name,
  isOpen,
  payload,
}: WithDrawersProps & { name: string }) {
  const dispatch = useAppDispatch();
  const organizationId = useAuthOrganizationId();
  const { pathname } = useLocation();
  const { id } = payload;
  const pending =
    useIsMutating({ mutationKey: [BANK_UPDATE, organizationId] }) > 0;
  useEffect(
    /** Dismiss this transaction's review on navigation or an account switch. */
    () => {
      /** Prevent an old account's review from reopening with the next route. */
      return () => {
        dispatch(closeDrawer(name));
      };
    },
    [dispatch, name, organizationId, pathname],
  );

  return (
    <Drawer
      name={name}
      isOpen={!!isOpen}
      size="min(520px, 100vw)"
      title={intl.get('banking.update.title')}
      isCloseButtonShown={!pending}
      canOutsideClickClose={!pending}
      canEscapeKeyClose={!pending}
    >
      <DrawerSuspense>
        {isOpen && typeof id === 'number' && <Review key={id} id={id} />}
      </DrawerSuspense>
    </Drawer>
  );
}

export const BankUpdateDrawer = withDrawers()(BankUpdateDrawerRoot);
