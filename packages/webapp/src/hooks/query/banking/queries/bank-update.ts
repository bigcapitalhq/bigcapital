import {
  fetchBankUpdateReview,
  resolveBankUpdate,
  type ResolveBankUpdateDto,
} from '@bigcapital/sdk-ts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  useAuthOrganizationId,
  useAuthUserId,
} from '../../../state/authentication';
import { useApiFetcher } from '../../../useRequest';
import { ACCOUNT_TRANSACTION } from '../../accounts/query-keys';
import { cashflowAccountsKeys } from '../../cashflow-accounts/query-keys';
import { invalidateBankingQueries } from '../invalidate-banking';
import { BANK_RECONCILIATION, BANK_UPDATE } from '../query-keys';

/** Hold the reviewed versions steady during confirmation and discard them on close. */
export function useBankUpdate(uncategorizedTransactionId: number) {
  const client = useQueryClient();
  const fetcher = useApiFetcher({
    enableCamelCaseTransform: true,
    suppressServerErrorToast: true,
  });
  const key = [
    BANK_UPDATE,
    useAuthOrganizationId(),
    useAuthUserId(),
    uncategorizedTransactionId,
  ] as const;
  const review = useQuery({
    queryKey: key,
    /** Fetch every feed row behind the selected posting. */
    queryFn: ({ signal }) =>
      fetchBankUpdateReview(fetcher, uncategorizedTransactionId, signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const resolve = useMutation({
    mutationKey: key,
    /** Submit only the versions that the reviewer saw. */
    mutationFn: (body: ResolveBankUpdateDto) =>
      resolveBankUpdate(fetcher, uncategorizedTransactionId, body),
    retry: false,
    gcTime: 0,
    /** Refresh the posting and outstanding badges, including after a conflicting review. */
    onSettled(_, __, body) {
      invalidateBankingQueries(client);
      void client.invalidateQueries({
        queryKey: cashflowAccountsKeys.transaction(body.postingId),
      });
      void client.invalidateQueries({ queryKey: [ACCOUNT_TRANSACTION] });
      void client.invalidateQueries({ queryKey: [BANK_RECONCILIATION] });
    },
  });
  return { review, resolve };
}
