import { Alert, Button, Callout, Intent, Spinner } from '@blueprintjs/core';
import { CheckIcon, TrashIcon } from '@blueprintjs/icons/next';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { errorMessage, t, type StatementAccount } from './statement';
import styles from './Statement.module.scss';
import { useDiscardStatement } from '@/hooks/query/banking/statement-imports';

const stages = ['upload', 'scan', 'review', 'post'] as const;

/** Identify the current stage and destination throughout the import. */
export function StatementStage({
  account,
  step,
  children,
}: {
  account: StatementAccount;
  step: (typeof stages)[number];
  children: ReactNode;
}) {
  const activeStep = useRef<HTMLLIElement>(null);
  useLayoutEffect(
    /** Keep keyboard focus in the drawer when advancing removes the previous action. */
    () => {
      activeStep.current?.focus();
    },
    [step],
  );

  return (
    <section className={step === 'review' ? styles.wide : styles.compact}>
      <ol className={styles.steps} aria-label={t('title')}>
        {stages.map(
          /** Mark only the completed steps as finished. */
          (stage, index) => {
            const done = index < stages.indexOf(step);
            return (
              <li
                key={stage}
                ref={step === stage ? activeStep : undefined}
                tabIndex={step === stage ? -1 : undefined}
                aria-current={step === stage ? 'step' : undefined}
                className={done ? styles.done : undefined}
              >
                <span>{done ? <CheckIcon /> : index + 1}</span>
                {t(stage)}
              </li>
            );
          },
        )}
      </ol>
      <div className={styles.account}>
        {account.name} <strong>{account.currencyCode}</strong>
      </div>
      {children}
    </section>
  );
}

/** Display a retryable loading failure or an accessible in-progress indicator. */
export function StatementLoading({
  error,
  retry,
  back,
}: {
  error?: unknown;
  retry?: () => void;
  back?: () => void;
}) {
  return (
    <div className={styles.center} role="status">
      {error ? (
        <>
          <Callout intent={Intent.DANGER}>{errorMessage(error)}</Callout>
          <div className={styles.buttons}>
            {back && <Button onClick={back}>{t('list')}</Button>}
            {retry && <Button onClick={retry}>{t('retry')}</Button>}
          </div>
        </>
      ) : (
        <>
          <Spinner size={28} />
          {t('loading')}
        </>
      )}
    </div>
  );
}

/** Require explicit confirmation before removing the private file and its edits. */
export function DiscardStatement({
  accountId,
  importId,
  onDiscard,
  disabled,
}: {
  accountId: number;
  importId: number;
  onDiscard: () => void;
  disabled?: boolean;
}) {
  const discard = useDiscardStatement(accountId);
  const [open, setOpen] = useState(false);

  /** Clear a previous failure before reopening the dialog. */
  function requestDiscard() {
    discard.reset();
    setOpen(true);
  }
  /** Leave the draft intact when the confirmation is dismissed. */
  function closeDialog() {
    setOpen(false);
  }
  /** Return to uploads only after the server has discarded this draft. */
  function confirmDiscard() {
    discard.mutate(importId, { onSuccess: onDiscard });
  }
  return (
    <>
      <Button
        minimal
        intent={Intent.DANGER}
        icon={<TrashIcon />}
        disabled={disabled}
        onClick={requestDiscard}
      >
        {t('discard')}
      </Button>
      <Alert
        isOpen={open}
        intent={Intent.DANGER}
        loading={discard.isPending}
        cancelButtonText={t('cancel')}
        confirmButtonText={t('discard')}
        onCancel={closeDialog}
        onConfirm={confirmDiscard}
      >
        <p>{t('discard_body')}</p>
        {discard.error && <p role="alert">{errorMessage(discard.error)}</p>}
      </Alert>
    </>
  );
}
