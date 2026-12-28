import { Button, Intent, Spinner } from '@blueprintjs/core';
import { Form, Formik, type FormikHelpers } from 'formik';
import { useMemo } from 'react';
import intl from 'react-intl-universal';
import { InviteUserFields } from './InviteUserFields';
import styles from './InviteUsersStep.module.scss';
import {
  getInitialInvites,
  validateInvites,
  type InviteFormValues,
} from './InviteUsersStep.schema';
import { WorkspaceStepFooter } from './WorkspaceStepFooter';
import { DrawerBody, FormattedMessage as T } from '@/components';
import { useBulkCreateInviteUsers, useRoles } from '@/hooks/query';
import { getDisposableEmailError } from '@/utils/account-email-errors';

interface InviteUsersStepProps {
  organizationId: string;
  workspaceName: string;
  onComplete: () => void;
}

export default function InviteUsersStep({
  organizationId,
  workspaceName,
  onComplete,
}: InviteUsersStepProps) {
  const {
    data: roles = [],
    isFetching,
    refetch,
  } = useRoles({ organizationId });
  const { mutate, isError } = useBulkCreateInviteUsers(organizationId);
  const defaultRoleId =
    roles.find((role) => role.slug === 'staff')?.id ??
    roles.find((role) => role.slug === 'standard')?.id ??
    null;
  const initialValues = useMemo(
    () => getInitialInvites(defaultRoleId),
    [defaultRoleId],
  );

  /**
   * Sends the invitations and keeps failed recipients available for correction.
   */
  const handleSubmit = (
    { invites }: InviteFormValues,
    { resetForm, setSubmitting }: FormikHelpers<InviteFormValues>,
  ) => {
    const recipients = invites.flatMap(({ email, roleId }) =>
      email.trim() && roleId != null ? [{ email: email.trim(), roleId }] : [],
    );
    if (!recipients.length || !roles.length) {
      setSubmitting(false);
      return;
    }

    mutate(
      { invites: recipients },
      {
        onSuccess: ({ failedInvites }) => {
          if (!failedInvites.length) {
            onComplete();
            return;
          }

          // Only failed invites should be submitted again, with their chosen roles.
          const failed = new Map<string, string>();
          for (const { email, error } of failedInvites) {
            failed.set(
              email.toLowerCase(),
              getDisposableEmailError(error) ??
                intl.get('create_workspace.invite.row_failed'),
            );
          }
          const remaining = invites.filter(({ email }) =>
            failed.has(email.trim().toLowerCase()),
          );
          resetForm({
            values: { invites: remaining },
            touched: { invites: remaining.map(() => ({ email: true })) },
            errors: {
              invites: remaining.map(
                /**
                 * Matches each retained row with its own rejection message.
                 */
                ({ email }) => ({
                  email: failed.get(email.trim().toLowerCase()),
                }),
              ),
            },
          });
        },
        onSettled: () => setSubmitting(false),
      },
    );
  };

  return (
    <Formik<InviteFormValues>
      initialValues={initialValues}
      enableReinitialize
      validate={validateInvites}
      onSubmit={handleSubmit}
    >
      {({ values, isSubmitting }) => (
        <Form aria-labelledby="invite-title" noValidate>
          <DrawerBody className={styles.body}>
            <div className={styles.content}>
              <header className={styles.header}>
                <h2 id="invite-title">
                  <T id="create_workspace.invite.title" />
                </h2>
                <p>
                  <T
                    id="create_workspace.invite.description"
                    values={{ name: workspaceName }}
                  />
                </p>
              </header>

              {roles.length ? (
                <InviteUserFields roles={roles} defaultRoleId={defaultRoleId} />
              ) : isFetching ? (
                <Spinner size={20} />
              ) : (
                <div className={styles.error} role="alert">
                  <T id="create_workspace.invite.roles_failed" />{' '}
                  <Button
                    type="button"
                    minimal
                    intent={Intent.PRIMARY}
                    onClick={() => refetch()}
                  >
                    <T id="create_workspace.invite.retry" />
                  </Button>
                </div>
              )}
              {isError && (
                <div className={styles.error} role="alert">
                  <T id="create_workspace.invite.send_failed" />
                </div>
              )}
            </div>
          </DrawerBody>
          <WorkspaceStepFooter>
            <Button type="button" onClick={onComplete} disabled={isSubmitting}>
              <T id="create_workspace.invite.skip" />
            </Button>
            <Button
              type="submit"
              intent={Intent.PRIMARY}
              disabled={
                !roles.length ||
                !values.invites.some(({ email }) => email.trim())
              }
              loading={isSubmitting}
            >
              <T id="create_workspace.invite.send_invites" />
            </Button>
          </WorkspaceStepFooter>
        </Form>
      )}
    </Formik>
  );
}
