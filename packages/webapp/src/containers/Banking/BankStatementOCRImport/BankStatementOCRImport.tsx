import {
  Button,
  Callout,
  Classes,
  H4,
  Intent,
  Spinner,
} from '@blueprintjs/core';
import { XIcon } from '@blueprintjs/icons/next';
import { lazy, useEffect, useState } from 'react';
import intl from 'react-intl-universal';
import { useHistory, useParams } from 'react-router-dom';
import { errorMessage, t, type StatementAccount } from './statement';
import styles from './Statement.module.scss';
import {
  DiscardStatement,
  StatementLoading,
  StatementStage,
} from './StatementStage';
import type { WithDrawersProps } from '@/containers/Drawer/withDrawers';
import type { BankStatementDraftDto } from '@bigcapital/sdk-ts';
import { Drawer, DrawerBody, DrawerSuspense } from '@/components';
import { AbilitySubject, CashflowAction } from '@/constants/abilityOption';
import { DRAWERS } from '@/constants/drawers';
import { useAccountTransactionsContext } from '@/containers/CashFlow/AccountTransactions/AccountTransactionsProvider';
import { withDrawers } from '@/containers/Drawer/withDrawers';
import {
  useRetryStatement,
  useStatementDraft,
  useStatementWritePending,
} from '@/hooks/query/banking/statement-imports';
import { useAbilityContext } from '@/hooks/utils';
import { closeDrawer, openDrawer } from '@/store/dashboard/dashboard.actions';
import { useAppDispatch } from '@/store/hooks';

const StatementUpload = lazy(
  /** Load the file picker and draft history only when the drawer opens. */
  () =>
    import('./StatementUpload').then(
      /** Adapt the named uploader for React.lazy. */
      (module) => ({ default: module.StatementUpload }),
    ),
);
const StatementReview = lazy(
  /** Load the table, document viewer and confirmation step for a ready draft. */
  () =>
    import('./StatementReview').then(
      /** Adapt the named review for React.lazy. */
      (module) => ({ default: module.StatementReview }),
    ),
);

/** Send old statement links to the same account's feed with its drawer open. */
export function StatementImportRedirect() {
  const { id, importId } = useParams<{ id: string; importId?: string }>();
  const history = useHistory();
  const dispatch = useAppDispatch();

  useEffect(
    /** Replace the legacy address so Back never revisits the redirect. */
    () => {
      const accountId = Number(id);
      if (!Number.isSafeInteger(accountId) || accountId <= 0) {
        history.replace('/bank-accounts');
        return;
      }
      dispatch(
        openDrawer(DRAWERS.BANK_STATEMENT_IMPORT, {
          accountId,
          importId: importId === undefined ? undefined : Number(importId),
        }),
      );
      history.replace(`/bank-accounts/${accountId}/transactions?filter=all`);
    },
    [dispatch, history, id, importId],
  );
  return null;
}

interface ImportDrawerProps extends WithDrawersProps {
  name: string;
}

/** Open the uploader or a resumable scan over the current account's transactions. */
function BankStatementOCRImportRoot({
  name,
  isOpen,
  payload,
}: ImportDrawerProps) {
  const {
    accountId,
    currentAccount: account,
    isCurrentAccountLoading,
  } = useAccountTransactionsContext();
  const dispatch = useAppDispatch();
  const history = useHistory();
  const allowed = useAbilityContext().can(
    CashflowAction.Create,
    AbilitySubject.Cashflow,
  );
  const [editing, setEditing] = useState(false);
  const pending = useStatementWritePending(accountId);
  const canClose = !pending && !editing;
  const matchesAccount = payload.accountId === accountId;
  const { importId } = payload;
  const title = t('title');

  useEffect(
    /** Clear an open drawer when navigating away or switching bank accounts. */
    () => {
      /** Keep the previous account's private draft out of a later visit. */
      return () => {
        dispatch(closeDrawer(name));
      };
    },
    [accountId, dispatch, name],
  );

  /** Dismiss the import without changing the user's feed or selected filters. */
  function close() {
    dispatch(closeDrawer(name));
  }
  /** Show the destination feed after posting, clearing any previous subfilter. */
  function posted() {
    close();
    history.replace(
      `/bank-accounts/${accountId}/transactions?filter=uncategorized`,
    );
  }
  /** Return to the uploader and the remaining drafts in the same drawer. */
  function list() {
    dispatch(openDrawer(name, { accountId }));
  }
  /** Keep the accepted scan in this drawer without adding a browser history entry. */
  function openDraft(draft: BankStatementDraftDto) {
    dispatch(openDrawer(name, { accountId, importId: draft.id }));
  }

  /** Wait for the current account before querying any private statement data. */
  function content() {
    if (!matchesAccount) return null;
    let body;
    if (isCurrentAccountLoading) {
      body = <StatementLoading />;
    } else if (
      !allowed ||
      !account?.active ||
      account.id !== accountId ||
      account.accountType !== 'bank'
    ) {
      body = (
        <div className={styles.center}>
          <Callout intent={Intent.WARNING}>{t('forbidden')}</Callout>
          <Button onClick={close}>{t('back')}</Button>
        </div>
      );
    } else if (importId === undefined) {
      return (
        <StatementUpload
          account={account}
          onOpen={openDraft}
          onCancel={close}
        />
      );
    } else if (
      typeof importId !== 'number' ||
      !Number.isSafeInteger(importId) ||
      importId <= 0
    ) {
      body = <StatementLoading error={{ status: 404 }} back={list} />;
    } else {
      body = (
        <StatementDraft
          key={importId}
          account={account}
          importId={importId}
          onBack={close}
          onList={list}
          onPosted={posted}
          onEditingChange={setEditing}
        />
      );
    }
    return <DrawerBody className={styles.body}>{body}</DrawerBody>;
  }

  // Each stage sets its own focus so Blueprint can handle Escape even after an editor unmounts.
  return (
    <Drawer
      name={name}
      isOpen={!!isOpen && matchesAccount}
      className={styles.drawer}
      size="var(--statement-drawer-width)"
      autoFocus={false}
      canEscapeKeyClose={canClose}
      canOutsideClickClose={canClose}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testId="bank-statement-import-drawer"
      >
        <div className={Classes.DRAWER_HEADER}>
          <H4>{title}</H4>
          <Button
            minimal
            className={Classes.DIALOG_CLOSE_BUTTON}
            icon={<XIcon size={20} />}
            aria-label={intl.get('close')}
            disabled={!canClose}
            onClick={close}
          />
        </div>
        <DrawerSuspense>{content()}</DrawerSuspense>
      </div>
    </Drawer>
  );
}

export const BankStatementOCRImport = withDrawers()(BankStatementOCRImportRoot);

/** Advance from the worker's actual status, including already posted and failed drafts. */
function StatementDraft({
  account,
  importId,
  onBack,
  onList,
  onPosted,
  onEditingChange,
}: {
  account: StatementAccount;
  importId: number;
  onBack: () => void;
  onList: () => void;
  onPosted: () => void;
  onEditingChange: (editing: boolean) => void;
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
        onPosted={onPosted}
        onEditingChange={onEditingChange}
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
          {!failed && <Spinner size={24} intent={Intent.PRIMARY} />}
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
          {failed && (
            <Callout intent={Intent.DANGER}>
              {t(draft.errorCode ?? 'SCAN_FAILED')}
            </Callout>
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
          <Button
            minimal={!failed}
            onClick={failed ? onList : onBack}
            disabled={retry.isPending}
          >
            {t(failed ? 'list' : 'leave')}
          </Button>
        </div>
      </div>
    </StatementStage>
  );
}
