import { Button, Callout, Intent, Spinner } from '@blueprintjs/core';
import { useHistory, useParams } from 'react-router-dom';
import { errorMessage, t, type StatementAccount } from './statement';
import styles from './Statement.module.scss';
import { StatementReview } from './StatementReview';
import {
  DiscardStatement,
  StatementLoading,
  StatementStage,
} from './StatementStage';
import { StatementUpload } from './StatementUpload';
import type { BankStatementDraftDto } from '@bigcapital/sdk-ts';
import { DashboardInsider } from '@/components';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { useAccount } from '@/hooks/query';
import {
  useRetryStatement,
  useStatementDraft,
} from '@/hooks/query/banking/statement-imports';
import { useAbilityContext } from '@/hooks/utils';

/** Open the uploader or a resumable scan for the bank account in the route. */
export function BankStatementOCRImport() {
  const { id, importId } = useParams<{ id: string; importId?: string }>();
  const history = useHistory();
  const allowed = useAbilityContext().can(
    CashflowAction.Create,
    AbilitySubject.Cashflow,
  );
  const accountId = Number(id);
  const valid = Number.isSafeInteger(accountId) && accountId > 0;
  const { data: account, isLoading } = useAccount(
    allowed && valid ? accountId : null,
  );
  const uploads = `/bank-accounts/${accountId}/statement-imports`;

  /** Return to the feed that receives the reviewed transactions. */
  function back() {
    history.replace(
      valid
        ? `/bank-accounts/${accountId}/transactions?filter=uncategorized`
        : '/bank-accounts',
    );
  }
  /** Drop the active draft from the address when starting over. */
  function list() {
    history.replace(uploads);
  }
  /** Keep a reloadable address for the accepted scan. */
  function openDraft(draft: BankStatementDraftDto) {
    history.push(uploads + '/' + draft.id);
  }

  return (
    <DashboardInsider className={styles.page} loading={isLoading}>
      {!allowed || !account?.active || account.accountType !== 'bank' ? (
        <div className={styles.center}>
          <Callout intent={Intent.WARNING}>{t('forbidden')}</Callout>
          <Button onClick={back}>{t('back')}</Button>
        </div>
      ) : importId === undefined ? (
        <StatementUpload
          key={accountId}
          account={account}
          onOpen={openDraft}
          onCancel={back}
        />
      ) : Number.isSafeInteger(Number(importId)) && Number(importId) > 0 ? (
        <StatementDraft
          key={uploads + '/' + importId}
          account={account}
          importId={Number(importId)}
          onBack={back}
          onList={list}
        />
      ) : (
        <StatementLoading error={{ status: 404 }} back={list} />
      )}
    </DashboardInsider>
  );
}

/** Advance from the worker's actual status, including already posted and failed drafts. */
function StatementDraft({
  account,
  importId,
  onBack,
  onList,
}: {
  account: StatementAccount;
  importId: number;
  onBack: () => void;
  onList: () => void;
}) {
  const {
    data: draft,
    error,
    refetch,
  } = useStatementDraft(account.id, importId);
  const retry = useRetryStatement(account.id, importId);

  /** Explicitly request another extraction of the same file. */
  function rescan() {
    retry.mutate();
  }
  if (error || !draft)
    return <StatementLoading error={error} retry={refetch} back={onList} />;
  if (draft.status === 'ready') {
    return (
      <StatementReview
        account={account}
        draft={draft}
        onBack={onBack}
        onList={onList}
        onReload={refetch}
      />
    );
  }
  if (draft.status === 'posted') {
    return (
      <StatementStage account={account} step="post">
        <div className={styles.center}>
          <Callout intent={Intent.SUCCESS}>
            {t('receipt', { count: draft.postedCount })}
          </Callout>
          <Button intent={Intent.PRIMARY} onClick={onBack}>
            {t('back')}
          </Button>
        </div>
      </StatementStage>
    );
  }
  if (draft.status === 'expired' || draft.status === 'cancelled')
    return <StatementLoading error={{ status: 404 }} back={onList} />;

  const failed = draft.status === 'failed';
  return (
    <StatementStage account={account} step="scan">
      <div className={styles.card}>
        <div className={styles.center} role="status">
          {!failed && <Spinner size={40} intent={Intent.PRIMARY} />}
          <h2>
            {t(
              failed
                ? 'failed'
                : draft.status === 'scanning'
                  ? 'scanning_title'
                  : 'queued_title',
            )}
          </h2>
          <strong className={styles.fileName}>{draft.fileName}</strong>
          {failed && draft.errorMessage && (
            <Callout intent={Intent.DANGER}>{draft.errorMessage}</Callout>
          )}
          {retry.error && (
            <Callout intent={Intent.DANGER}>
              {errorMessage(retry.error)}
            </Callout>
          )}
          <p>{t(failed ? 'retry_cost' : 'wait')}</p>
          {failed && (
            <Button
              intent={Intent.PRIMARY}
              loading={retry.isPending}
              onClick={rescan}
            >
              {t('rescan')}
            </Button>
          )}
        </div>
        <div className={styles.footer}>
          <DiscardStatement
            accountId={account.id}
            importId={importId}
            onDiscard={onList}
            disabled={retry.isPending}
          />
          <Button onClick={failed ? onList : onBack} disabled={retry.isPending}>
            {t(failed ? 'list' : 'leave')}
          </Button>
        </div>
      </div>
    </StatementStage>
  );
}
