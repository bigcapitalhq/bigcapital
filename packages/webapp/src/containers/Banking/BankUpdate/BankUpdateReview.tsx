import { Alert, Button, Callout, Classes, H5, Intent } from '@blueprintjs/core';
import { useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory } from 'react-router-dom';
import { previewBankUpdate, t } from './bankUpdate';
import { BankUpdateForm, useBankUpdateChoices } from './BankUpdateForm';
import { BankUpdateDetails, BankUpdateSummary } from './BankUpdateSummary';
import type {
  BankUpdateReviewDto,
  ResolveBankUpdateDto,
} from '@bigcapital/sdk-ts';
import {
  AppToaster,
  Card,
  DrawerBody,
  DrawerLoading,
  Group,
  Stack,
} from '@/components';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import { useBankUpdate } from '@/hooks/query/banking/queries/bank-update';
import { useDrawerActions } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils';

/** Explain unavailable actions without blocking acknowledgment of the bank's update. */
function BankUpdateNotice({
  data,
  canResolve,
  resolved,
}: {
  data: BankUpdateReviewDto;
  canResolve: boolean;
  resolved: boolean;
}) {
  const history = useHistory();
  const { closeDrawer } = useDrawerActions();

  /** Open the statement for the reconciled side of a transfer. */
  function viewReconciliation() {
    closeDrawer(DRAWERS.BANK_UPDATE);
    history.push(
      `/bank-accounts/${data.reconciliationAccountId ?? data.accountId}/reconciliations/${data.reconciliationId}`,
    );
  }

  if (data.reconciliationId != null) {
    return (
      <Callout>
        <p>{t('reconciled')}</p>
        <Button
          small
          onClick={viewReconciliation}
          data-testId="bank-update-reconciliation"
        >
          {t('view_reconciliation')}
        </Button>
      </Callout>
    );
  }
  if (resolved) return <Callout>{t('acknowledged')}</Callout>;
  if (!canResolve) return <Callout>{t('read_only')}</Callout>;
  if (!data.canRecategorize)
    return <Callout>{t(data.isLocked ? 'locked' : 'incompatible')}</Callout>;
  return <Callout>{t(data.rows.length > 1 ? 'group' : 'explain')}</Callout>;
}

/** Confirm one decision for all outstanding revisions without changing the posting while editing. */
export function BankUpdateReview({ id }: { id: number }) {
  const { review, resolve } = useBankUpdate(id);
  const { closeDrawer } = useDrawerActions();
  const ability = useAbilityContext();
  const canResolve =
    ability.can(CashflowAction.View, AbilitySubject.Cashflow) &&
    ability.can(CashflowAction.Create, AbilitySubject.Cashflow) &&
    ability.can(CashflowAction.Delete, AbilitySubject.Cashflow);
  const [editing, setEditing] = useState(false);
  const [decision, setDecision] = useState<ResolveBankUpdateDto>();
  const { data } = review;
  const choices = useBankUpdateChoices({ editing, hasReview: !!data });
  const error = resolve.error ?? review.error;
  const stale =
    error &&
    typeof error === 'object' &&
    'status' in error &&
    error.status === 409;

  /** Drop obsolete form values and explicitly reload the bank's latest versions. */
  function reload() {
    setDecision(undefined);
    setEditing(false);
    resolve.reset();
    void review.refetch();
  }

  if (review.isFetching) return <DrawerLoading loading />;
  if (
    !data ||
    review.isError ||
    stale ||
    !data.rows.some(
      /** A sync can withdraw the change before the review opens. */
      (row) => row.update,
    )
  ) {
    return (
      <DrawerBody>
        <Card>
          <Callout intent={Intent.WARNING}>
            <p>{t(stale ? 'stale' : 'unavailable')}</p>
            <Button onClick={reload}>{intl.get('refresh')}</Button>
          </Callout>
        </Card>
      </DrawerBody>
    );
  }

  const { postingId, posting, accountId } = data;
  const preview = previewBankUpdate(data);
  const { versions, original, proposed, removed, allRemoved, isDeposit, date } =
    preview;
  const resolved = versions.length === 0;
  const keep = decision?.action === 'keep';
  const applyLabel = t(allRemoved ? 'reverse' : 'apply');
  const confirmMessage = keep
    ? 'confirm_keep'
    : allRemoved
      ? 'confirm_reverse'
      : 'confirm_apply';

  /** Mark every outstanding revision as seen without changing any posted amount. */
  function keepRecorded() {
    setDecision({ postingId, versions, action: 'keep' });
  }

  /** Review the revised posting or confirm reversal if the bank removed every row. */
  function startReview() {
    if (allRemoved) setDecision({ postingId, versions, action: 'apply' });
    else setEditing(true);
  }

  /** Ask for confirmation only after validating the replacement categorization. */
  function reviewPosting(values: BankUpdateReviewDto['posting']) {
    setDecision({ postingId, versions, action: 'apply', posting: values });
  }

  /** Leave the ledger unchanged and return to the comparison. */
  function cancelEdit() {
    resolve.reset();
    setEditing(false);
  }

  /** Dismiss the confirmation without discarding any form edits. */
  function cancelDecision() {
    setDecision(undefined);
  }

  /** Submit exactly the confirmed posting and versions once. */
  function confirmDecision() {
    if (!decision || resolve.isPending) return;
    resolve.mutate(decision, {
      /** Close the review only after the server has saved the decision. */
      onSuccess() {
        closeDrawer(DRAWERS.BANK_UPDATE);
        AppToaster.show({
          intent: Intent.SUCCESS,
          message: t(keep ? 'kept' : 'applied'),
        });
      },
      onError: cancelDecision,
    });
  }

  return (
    <Stack
      spacing={0}
      flex={1}
      minHeight={0}
      role="dialog"
      aria-label={t('title')}
      aria-modal="true"
      data-testId="bank-update-drawer"
    >
      <DrawerBody>
        <Card>
          <Stack>
            <BankUpdateSummary
              data={data}
              preview={preview}
              editing={editing}
            />
            {editing ? (
              <>
                <H5>{t('edit_title')}</H5>
                <BankUpdateForm
                  posting={posting}
                  choices={choices}
                  date={date}
                  accountId={accountId}
                  isDeposit={isDeposit}
                  onReview={reviewPosting}
                />
              </>
            ) : (
              <>
                <BankUpdateDetails data={data} accounts={choices?.accounts} />
                <BankUpdateNotice
                  data={data}
                  canResolve={canResolve}
                  resolved={resolved}
                />
              </>
            )}
          </Stack>
        </Card>
      </DrawerBody>
      {!resolved && canResolve && (
        <footer className={Classes.DRAWER_FOOTER}>
          {resolve.isError && (
            <Callout intent={Intent.DANGER} role="alert">
              {t('failed')}
            </Callout>
          )}
          <Group position="right" spacing={8}>
            {editing ? (
              <>
                <Button onClick={cancelEdit}>{intl.get('cancel')}</Button>
                <Button
                  key="apply"
                  form="bank-update-form"
                  type="submit"
                  disabled={!choices}
                  intent={Intent.PRIMARY}
                  data-testId="bank-update-apply"
                >
                  {applyLabel}
                </Button>
              </>
            ) : (
              <>
                <Button onClick={keepRecorded} data-testId="bank-update-keep">
                  {t('keep')}
                </Button>
                {data.canRecategorize && (
                  <Button
                    onClick={startReview}
                    intent={allRemoved ? Intent.DANGER : Intent.PRIMARY}
                    data-testId="bank-update-review"
                  >
                    {allRemoved ? applyLabel : t('review')}
                  </Button>
                )}
              </>
            )}
          </Group>
        </footer>
      )}
      <Alert
        isOpen={!!decision}
        intent={keep ? Intent.PRIMARY : Intent.WARNING}
        loading={resolve.isPending}
        cancelButtonText={intl.get('cancel')}
        confirmButtonText={keep ? t('keep') : applyLabel}
        canEscapeKeyCancel={!resolve.isPending}
        onCancel={cancelDecision}
        onConfirm={confirmDecision}
      >
        <p>{t(confirmMessage, { original, proposed })}</p>
        {!keep && removed > 0 && !allRemoved && <p>{t('exclude')}</p>}
      </Alert>
    </Stack>
  );
}
