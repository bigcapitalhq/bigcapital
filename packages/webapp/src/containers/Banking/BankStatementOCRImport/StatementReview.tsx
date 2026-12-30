import { Button, Callout, Intent, Tooltip } from '@blueprintjs/core';
import { ArrowRightIcon, FileLinesIcon } from '@blueprintjs/icons/next';
import { useEffect, useState } from 'react';
import { useHistory } from 'react-router-dom';
import {
  errorMessage,
  errorStatus,
  formatAmount,
  formatStatementDate,
  getSelection,
  t,
  type StatementAccount,
  type StatementSelection,
} from './statement';
import styles from './Statement.module.scss';
import { StatementDocument } from './StatementDocument';
import {
  DiscardStatement,
  StatementLoading,
  StatementStage,
} from './StatementStage';
import { StatementTable, type EditingRow } from './StatementTable';
import type {
  BankStatementDraftDto,
  BankStatementDraftRowDto,
  BankStatementRowEditDto,
} from '@bigcapital/sdk-ts';
import { AppToaster } from '@/components';
import {
  usePostStatement,
  useSaveStatementRows,
  useStatementRows,
} from '@/hooks/query/banking/statement-imports';

interface ReviewProps {
  draft: BankStatementDraftDto;
  account: StatementAccount;
  onBack: () => void;
  onList: () => void;
  onPosted: () => void;
  onEditingChange: (editing: boolean) => void;
  onReload: () => void;
}

/** Show the selected counts and signed net amount before posting. */
function SelectionTotals({ selection }: { selection: StatementSelection }) {
  return (
    <dl className={styles.totals} aria-live="polite">
      <div>
        <dt>{t('selected')}</dt>
        <dd>{t('count', { count: selection.count })}</dd>
      </div>
      <div>
        <dt>{t('skipped')}</dt>
        <dd>{t('count', { count: selection.skipped })}</dd>
      </div>
      <div className={styles.amount}>
        <dt>{t('deposits')}</dt>
        <dd dir="ltr">{formatAmount(selection.deposits)}</dd>
      </div>
      <div className={styles.amount}>
        <dt>{t('withdrawals')}</dt>
        <dd dir="ltr">{formatAmount(selection.withdrawals)}</dd>
      </div>
      <div className={styles.amount}>
        <dt>{t('net')}</dt>
        <dd dir="ltr">{formatAmount(selection.net)}</dd>
      </div>
    </dl>
  );
}

/** Keep statement-level evidence separate from the totals of the selected transactions. */
function StatementDetails({ draft }: { draft: BankStatementDraftDto }) {
  return (
    <div className={styles.details}>
      <strong className={styles.fileName}>{draft.fileName}</strong>
      {draft.bankName && <span>{draft.bankName}</span>}
      {(draft.statementStartDate || draft.statementEndDate) && (
        <span>
          {[draft.statementStartDate, draft.statementEndDate]
            .filter(
              /** Keep a single known boundary when the other date is missing. */
              (date): date is string => !!date,
            )
            .map(formatStatementDate)
            .join(' – ')}
        </span>
      )}
      {draft.openingBalance != null && (
        <span className={styles.balance}>
          {t('opening')} <bdi>{formatAmount(draft.openingBalance)}</bdi>
        </span>
      )}
      {draft.closingBalance != null && (
        <span className={styles.balance}>
          {t('closing')} <bdi>{formatAmount(draft.closingBalance)}</bdi>
        </span>
      )}
    </div>
  );
}

/** Save corrections and exclusions immediately, keeping duplicate consent local to this review. */
export function StatementReview({
  account,
  draft,
  onBack,
  onList,
  onPosted,
  onEditingChange,
  onReload,
}: ReviewProps) {
  const history = useHistory();
  const {
    data: review,
    error,
    refetch,
    isFetching,
  } = useStatementRows(account.id, draft.id);
  const save = useSaveStatementRows(account.id, draft.id);
  const post = usePostStatement(account.id, draft.id);
  const [editing, setEditing] = useState<EditingRow>(null);
  const [confirmed, setConfirmed] = useState<Set<number>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [page, setPage] = useState<number | null>(null);
  const editorOpen = editing !== null && !!review && !error;

  useEffect(
    /** Keep Escape and backdrop clicks from losing a pending row correction. */
    () => {
      if (!editorOpen) return;
      onEditingChange(true);
      /** Restore drawer dismissal when the row editor is no longer mounted. */
      return () => onEditingChange(false);
    },
    [editorOpen, onEditingChange],
  );

  if (!review || error)
    return <StatementLoading error={error} retry={refetch} back={onList} />;
  const { rows, summary, revision } = review;
  const selection = getSelection(review, confirmed);
  const selectionHint = selection.count ? undefined : t('NO_SELECTED_ROWS');
  const failure = save.error ?? post.error;
  const status = errorStatus(failure);
  const stale =
    status === 409 ||
    status === 422 ||
    status === 404 ||
    draft.revision !== revision;
  const pending = save.isPending || post.isPending || isFetching;
  const blocked =
    stale ||
    pending ||
    editing !== null ||
    selection.errors.length > 0 ||
    !selection.count;

  /** Replace local choices with the latest saved revision after a conflicting change. */
  function reload() {
    save.reset();
    post.reset();
    setEditing(null);
    setConfirmed(new Set());
    setConfirming(false);
    onReload();
    void refetch();
  }

  /** Keep only explicit confirmations that still refer to the same unmodified duplicate. */
  function update(edit: BankStatementRowEditDto, includeDuplicate = false) {
    if (pending || stale) return;
    save.mutate(
      { revision, rows: [edit] },
      {
        /** Reconcile the selection with the server's recomputed rows after every edit. */
        onSuccess(saved) {
          const next = new Set<number>();
          let duplicatesChanged = false;
          for (const row of saved.rows) {
            const previous = rows[row.rowIndex];
            if (
              previous?.duplicateReasons.join() !==
                row.duplicateReasons.join() &&
              (previous?.isDuplicate || row.isDuplicate)
            ) {
              duplicatesChanged = true;
              continue;
            }
            if (!row.isDuplicate || row.isExcluded) continue;
            if (row.id === edit.id ? includeDuplicate : confirmed.has(row.id))
              next.add(row.id);
          }
          if (duplicatesChanged) {
            AppToaster.show({ intent: Intent.WARNING, message: t('changed') });
          }
          setConfirmed(next);
          setEditing(null);
        },
      },
    );
  }
  /** Persist normal exclusions and require explicit inclusion of each possible duplicate. */
  function toggle(row: BankStatementDraftRowDto) {
    if (row.isDuplicate && !row.isExcluded) {
      const next = new Set(confirmed);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      setConfirmed(next);
    } else {
      update({ id: row.id, isExcluded: !row.isExcluded }, row.isDuplicate);
    }
  }
  /** Close the document to release its private object URL. */
  function hideDocument() {
    setPage(null);
  }
  /** Open the original on the page cited for the selected transaction. */
  function showRow(row: BankStatementDraftRowDto) {
    setPage(row.pageNumber ?? 1);
  }
  /** Show the current editor's page if one is open. */
  function toggleDocument() {
    const active = rows.find(
      /** Locate the current correction without depending on the active row filter. */
      (row) => row.id === editing,
    );
    setPage(page === null ? (active?.pageNumber ?? 1) : null);
  }
  /** Require a separate review of totals before writing any bank transactions. */
  function confirm() {
    if (!blocked) setConfirming(true);
  }
  /** Leave confirmation without posting or losing saved changes. */
  function returnToReview() {
    post.reset();
    setConfirming(false);
  }
  /** Post this exact revision and selection, retaining them for idempotent network retries. */
  async function submit() {
    if (blocked || !confirming) return;
    const location = history.location;
    try {
      const receipt = await post.mutateAsync({
        revision,
        ...(selection.duplicateIds.length
          ? { confirmedDuplicateRowIds: selection.duplicateIds }
          : {}),
      });
      if (history.location !== location) return;
      AppToaster.show({
        intent: Intent.SUCCESS,
        message: t('receipt', { count: receipt.postedCount }),
      });
      onPosted();
    } catch {
      // The mutation error below keeps the exact request available for a manual retry.
    }
  }
  const feedback = (failure || stale) && (
    <Callout intent={Intent.DANGER} role="alert">
      {failure
        ? errorMessage(failure, post.error ? 'retry_post' : 'save_failed')
        : t('stale')}
      {stale && (
        <Button small onClick={reload} disabled={pending}>
          {t('reload')}
        </Button>
      )}
    </Callout>
  );
  const notes = (
    <>
      {draft.isRepeatedFile && (
        <Callout intent={Intent.WARNING}>{t('repeat')}</Callout>
      )}
      {summary.warnings.map(
        /** Explain statement checks using the full balance discrepancy and account currency. */
        (code) => (
          <Callout key={code} intent={Intent.WARNING}>
            {t(code, {
              difference: formatAmount(summary.balanceDifference ?? 0),
              account: account.currencyCode,
            })}
          </Callout>
        ),
      )}
    </>
  );

  if (confirming)
    return (
      <StatementStage account={account} step="post">
        <div className={styles.card}>
          <div className={styles.content}>
            <h2>{t('post_title')}</h2>
            <StatementDetails draft={draft} />
            <p>{t('post_help', { account: account.name })}</p>
            <SelectionTotals selection={selection} />
            {notes}
            {!!selection.duplicateIds.length && (
              <Callout intent={Intent.WARNING}>
                {t('confirmed', { count: selection.duplicateIds.length })}
              </Callout>
            )}
            <p>{t('post_warning')}</p>
            {feedback}
          </div>
          <div className={styles.footer}>
            <Button onClick={returnToReview} disabled={pending}>
              {t('return_review')}
            </Button>
            <Button
              intent={Intent.PRIMARY}
              onClick={submit}
              disabled={blocked}
              loading={post.isPending}
            >
              {t('post_title')}
            </Button>
          </div>
        </div>
      </StatementStage>
    );

  return (
    <StatementStage account={account} step="review">
      <div className={styles.card}>
        <div className={styles.reviewHead}>
          <div className={styles.heading}>
            <h2>{t('review_title')}</h2>
            <Button
              small
              icon={<FileLinesIcon />}
              active={page !== null}
              onClick={toggleDocument}
            >
              {t(page !== null ? 'hide' : 'original')}
            </Button>
          </div>
          <div className={styles.reviewCallouts}>
            {notes}
            {selection.errors.map(
              /** Show other blockers here and explain an empty selection at the disabled action. */
              (code) =>
                code !== 'NO_SELECTED_ROWS' && (
                  <Callout key={code} intent={Intent.DANGER}>
                    {t(code, {
                      account: account.currencyCode,
                      statement: draft.currencyCode ?? '',
                    })}
                  </Callout>
                ),
            )}
            {feedback}
          </div>
        </div>
        <div className={page !== null ? styles.split : undefined}>
          <div className={styles.tablePanel}>
            <StatementTable
              rows={rows}
              confirmed={confirmed}
              editing={editing}
              onEdit={setEditing}
              onSave={update}
              onToggle={toggle}
              busy={pending || stale}
              savingEdit={save.isPending ? save.variables.rows[0] : undefined}
              onPreview={showRow}
              previewing={page !== null}
            />
          </div>
          {page !== null && (
            <StatementDocument
              draft={draft}
              pageNumber={page}
              onClose={hideDocument}
            />
          )}
        </div>
        <div className={styles.footer}>
          <DiscardStatement
            accountId={account.id}
            importId={draft.id}
            onDiscard={onList}
            disabled={pending || stale}
          />
          <div className={styles.buttons}>
            <Button
              minimal
              disabled={pending || editing !== null}
              onClick={onBack}
            >
              {t('leave')}
            </Button>
            <Tooltip
              placement="top"
              disabled={!selectionHint}
              content={<span role="tooltip">{selectionHint}</span>}
            >
              <span aria-description={selectionHint}>
                <Button
                  intent={Intent.PRIMARY}
                  endIcon={<ArrowRightIcon />}
                  disabled={blocked}
                  onClick={confirm}
                >
                  {t('next')}
                </Button>
              </span>
            </Tooltip>
          </div>
        </div>
      </div>
    </StatementStage>
  );
}
