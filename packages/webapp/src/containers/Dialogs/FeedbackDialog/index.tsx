import { Intent } from '@blueprintjs/core';
import { lazy } from 'react';
import intl from 'react-intl-universal';
import styles from './FeedbackDialog.module.scss';
import type { DialogBaseProps } from '@/components/DialogReduxConnect';
import type { SubmitFeedbackRequest } from '@bigcapital/sdk-ts';
import { AppToaster, Dialog, DialogSuspense } from '@/components';
import withDialogRedux from '@/components/DialogReduxConnect';
import { useSubmitFeedback } from '@/hooks/query/feedback';
import { useDialogActions } from '@/hooks/state/dashboard';

const FeedbackForm = lazy(
  /**
   * Load the feedback controls when the user first opens the dialog.
   */
  async () => {
    const form = await import('./FeedbackForm');
    return { default: form.FeedbackForm };
  },
);

/**
 * Keep the dialog open until the server acknowledges the feedback.
 */
function FeedbackDialogRoot({
  dialogName,
  isOpen,
}: DialogBaseProps & { dialogName: string }) {
  const { closeDialog } = useDialogActions();
  const { mutateAsync, isPending, reset } = useSubmitFeedback();

  /**
   * Dismiss the current draft without navigating away from the page.
   */
  function close() {
    closeDialog(dialogName);
  }

  /**
   * Let the form handle errors without clearing the user's draft.
   */
  async function submit(feedback: SubmitFeedbackRequest) {
    await mutateAsync(feedback);
    close();
    AppToaster.show({
      intent: Intent.SUCCESS,
      message: intl.get('feedback.success'),
    });
  }

  return (
    <Dialog
      name={dialogName}
      title={intl.get('feedback.title')}
      className={styles.dialog}
      isOpen={isOpen}
      isCloseButtonShown={!isPending}
      canEscapeKeyClose={!isPending}
      canOutsideClickClose={!isPending}
      onClosed={reset}
    >
      <DialogSuspense>
        <FeedbackForm onSubmit={submit} />
      </DialogSuspense>
    </Dialog>
  );
}

export const FeedbackDialog = withDialogRedux()(FeedbackDialogRoot);
