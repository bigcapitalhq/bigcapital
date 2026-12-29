import * as FF from 'fp-ts/function';
import { Suspense } from 'react';
import styled from 'styled-components';
import { CategorizeTransactionBoot } from './CategorizeTransactionBoot';
import { CategorizeTransactionForm } from './CategorizeTransactionForm';
import type { WithBankingProps } from '@/containers/CashFlow/withBanking';
import { ContentLoading } from '@/components/Loading';
import { withBanking } from '@/containers/CashFlow/withBanking';

interface CategorizeTransactionContentRootProps
  extends Pick<WithBankingProps, 'transactionsToCategorizeIdsSelected'> {}

function CategorizeTransactionContentRoot({
  transactionsToCategorizeIdsSelected,
}: CategorizeTransactionContentRootProps) {
  return (
    <CategorizeTransactionBoot
      uncategorizedTransactionsIds={transactionsToCategorizeIdsSelected.filter(
        (id): id is number => typeof id === 'number',
      )}
    >
      <CategorizeTransactionDrawerBody>
        <Suspense fallback={<ContentLoading />}>
          <CategorizeTransactionForm />
        </Suspense>
      </CategorizeTransactionDrawerBody>
    </CategorizeTransactionBoot>
  );
}

export const CategorizeTransactionContent = FF.pipe(
  CategorizeTransactionContentRoot,
  withBanking(({ transactionsToCategorizeIdsSelected }) => ({
    transactionsToCategorizeIdsSelected,
  })),
);

const CategorizeTransactionDrawerBody = styled.div`
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
`;
