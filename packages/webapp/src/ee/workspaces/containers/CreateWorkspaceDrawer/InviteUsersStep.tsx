import { Button, FormGroup, InputGroup, Intent } from '@blueprintjs/core';
import { useRef, useState, type FormEvent } from 'react';
import intl from 'react-intl-universal';
import * as Yup from 'yup';
import styles from './InviteUsersStep.module.scss';
import type { Role } from '@bigcapital/sdk-ts';
import { BPSelect, DrawerBody, FormattedMessage as T } from '@/components';
import { useBulkCreateInviteUsers, useRoles } from '@/hooks/query';

interface InviteRow {
  id: number;
  email: string;
  roleId?: number;
  error?: 'invalid_email' | 'duplicate_email' | 'role_required' | 'row_failed';
}

interface InviteUsersStepProps {
  organizationId: string;
  workspaceName: string;
  onComplete: () => void;
}

const emailSchema = Yup.string().email();

export default function InviteUsersStep({
  organizationId,
  workspaceName,
  onComplete,
}: InviteUsersStepProps) {
  const { data: roles, isFetching, refetch } = useRoles({ organizationId });
  const { mutate, isPending, isError } = useBulkCreateInviteUsers({
    organizationId,
  });
  const [rows, setRows] = useState<InviteRow[]>([{ id: 0, email: '' }]);
  const nextId = useRef(1);

  const defaultRoleId =
    roles?.find((role) => role.slug === 'staff')?.id ??
    roles?.find((role) => role.slug === 'standard')?.id;
  const canSend = !!roles?.length && rows.some((row) => row.email.trim());

  const addRow = () => {
    const id = nextId.current++;
    setRows((current) => [...current, { id, email: '' }]);
  };

  const updateRow = (
    id: number,
    changes: Partial<Pick<InviteRow, 'email' | 'roleId'>>,
  ) => {
    setRows((current) =>
      current.map((row) =>
        row.id === id ? { ...row, ...changes, error: undefined } : row,
      ),
    );
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSend || isPending) return;

    const emails = new Set<string>();
    const invites: { email: string; roleId: number }[] = [];
    const validated = rows.map((row): InviteRow => {
      const email = row.email.trim();
      const roleId = row.roleId ?? defaultRoleId;
      let error: InviteRow['error'];

      if (email) {
        if (!emailSchema.isValidSync(email)) {
          error = 'invalid_email';
        } else if (emails.has(email.toLowerCase())) {
          error = 'duplicate_email';
        } else if (roleId == null) {
          error = 'role_required';
        } else {
          invites.push({ email, roleId });
        }
        emails.add(email.toLowerCase());
      }
      return { ...row, email, error };
    });

    setRows(validated);
    if (validated.some((row) => row.error)) return;

    mutate(
      { invites },
      {
        onSuccess: ({ failedInvites }) => {
          if (!failedInvites.length) {
            onComplete();
            return;
          }
          // Successful invitations must not be sent a second time on retry.
          const failed = new Set(
            failedInvites.map(({ email }) => email.toLowerCase()),
          );
          setRows(
            validated
              .filter((row) => failed.has(row.email.toLowerCase()))
              .map((row) => ({ ...row, error: 'row_failed' })),
          );
        },
      },
    );
  };

  return (
    <DrawerBody className={styles.body}>
      <section className={styles.content} aria-labelledby="invite-title">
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

        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.fields}>
            {rows.map(({ id, email, roleId, error }, index) => {
              const emailId = `invite-email-${id}`;
              const roleInputId = `invite-role-${id}`;
              const errorId = error ? `invite-error-${id}` : undefined;
              const roleError = error === 'role_required';
              const emailError = !!error && !roleError;
              const emailIntent = emailError ? Intent.DANGER : Intent.NONE;

              return (
                <div className={styles.row} key={id}>
                  <FormGroup
                    label={intl.get('create_workspace.invite.email')}
                    labelFor={emailId}
                    intent={emailIntent}
                  >
                    <InputGroup
                      id={emailId}
                      type="email"
                      dir="ltr"
                      large
                      intent={emailIntent}
                      value={email}
                      autoFocus={index > 0}
                      disabled={isPending}
                      aria-invalid={emailError}
                      aria-describedby={emailError ? errorId : undefined}
                      onChange={(e) => updateRow(id, { email: e.target.value })}
                    />
                  </FormGroup>
                  <FormGroup
                    label={intl.get('create_workspace.invite.role')}
                    labelFor={roleInputId}
                    intent={roleError ? Intent.DANGER : Intent.NONE}
                  >
                    <BPSelect<Role>
                      items={roles ?? []}
                      valueAccessor="id"
                      textAccessor="name"
                      selectedValue={roleId ?? defaultRoleId ?? ''}
                      onItemChange={(role: Role) =>
                        updateRow(id, { roleId: role.id })
                      }
                      placeholder={
                        isFetching
                          ? '…'
                          : intl.get('create_workspace.invite.select_role')
                      }
                      disabled={isPending || !roles?.length}
                      popoverProps={{ minimal: true }}
                      buttonProps={{
                        id: roleInputId,
                        type: 'button',
                        large: true,
                        'aria-invalid': roleError,
                        'aria-describedby': roleError ? errorId : undefined,
                      }}
                    />
                  </FormGroup>
                  {rows.length > 1 && (
                    <Button
                      type="button"
                      className={styles.remove}
                      icon="cross"
                      minimal
                      aria-label={intl.get('create_workspace.invite.remove', {
                        number: index + 1,
                      })}
                      disabled={isPending}
                      onClick={() =>
                        setRows((current) =>
                          current.filter((row) => row.id !== id),
                        )
                      }
                    />
                  )}
                  {error && (
                    <div className={styles.error} role="alert" id={errorId}>
                      <T id={`create_workspace.invite.${error}`} />
                    </div>
                  )}
                </div>
              );
            })}

            {!roles?.length && !isFetching ? (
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
            ) : (
              <Button
                type="button"
                className={styles.add}
                icon="plus"
                minimal
                onClick={addRow}
                disabled={isPending || !roles?.length}
              >
                <T id="create_workspace.invite.add_another" />
              </Button>
            )}

            {isError && (
              <div className={styles.error} role="alert">
                <T id="create_workspace.invite.send_failed" />
              </div>
            )}
          </div>
          <footer className={styles.actions}>
            <Button
              type="button"
              minimal
              onClick={onComplete}
              disabled={isPending}
            >
              <T id="create_workspace.invite.skip" />
            </Button>
            <Button
              type="submit"
              intent={Intent.PRIMARY}
              icon="send-message"
              disabled={!canSend}
              loading={isPending}
            >
              <T id="create_workspace.invite.send_invites" />
            </Button>
          </footer>
        </form>
      </section>
    </DrawerBody>
  );
}
