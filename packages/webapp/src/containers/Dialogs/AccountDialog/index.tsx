import * as FF from 'fp-ts/function';
import React, { lazy } from 'react';
import type { AccountDialogPayload } from './types';
import { Dialog, DialogSuspense, FormattedMessage as T } from '@/components';
import withDialogRedux, {
  DialogBaseProps,
} from '@/components/DialogReduxConnect';
import styles from '@/style/pages/Accounts/AccountFormDialog.module.scss';

const AccountDialogContent = lazy(() =>
  import('./AccountDialogContent').then((m) => ({
    default: m.AccountDialogContent,
  })),
);

interface AccountFormDialogProps extends DialogBaseProps {
  dialogName: string;
  payload: AccountDialogPayload;
}

/**
 * Opens the account editor with its scoped dialog layout.
 */
function AccountFormDialog({
  dialogName,
  payload = { action: '', accountId: null },
  isOpen,
}: AccountFormDialogProps): React.ReactElement {
  return (
    <Dialog
      name={dialogName}
      title={
        payload.action === 'edit' ? (
          <T id={'edit_account'} />
        ) : (
          <T id={'new_account'} />
        )
      }
      className={styles.dialog}
      autoFocus={true}
      canEscapeKeyClose={true}
      isOpen={isOpen}
    >
      <DialogSuspense testId={'account-form-dialog'}>
        <AccountDialogContent dialogName={dialogName} payload={payload} />
      </DialogSuspense>
    </Dialog>
  );
}

export const index = FF.pipe(AccountFormDialog, withDialogRedux());
