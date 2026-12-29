import { Suspense, lazy } from 'react';
import { AppContentShell } from '@/components/AppShell';
import { ContentLoading } from '@/components/Loading';

const CategorizeTransactionAside = lazy(() =>
  import('../CategorizeTransactionAside/CategorizeTransactionAside').then(
    (module) => ({ default: module.CategorizeTransactionAside }),
  ),
);

export function AccountTransactionsAside() {
  return (
    <AppContentShell.Aside>
      <Suspense fallback={<ContentLoading />}>
        <CategorizeTransactionAside />
      </Suspense>
    </AppContentShell.Aside>
  );
}
