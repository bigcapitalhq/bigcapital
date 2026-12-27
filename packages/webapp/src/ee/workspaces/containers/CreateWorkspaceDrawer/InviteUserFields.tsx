import { Button } from '@blueprintjs/core';
import { PlusIcon, XIcon } from '@blueprintjs/icons/next';
import { ErrorMessage, FieldArray, useFormikContext } from 'formik';
import { useRef } from 'react';
import intl from 'react-intl-universal';
import styles from './InviteUsersStep.module.scss';
import {
  INITIAL_INVITE_COUNT,
  type InviteFormValues,
} from './InviteUsersStep.schema';
import type { RolesListResponse } from '@bigcapital/sdk-ts';
import {
  FFormGroup,
  FInputGroup,
  FSelect,
  FormattedMessage as T,
} from '@/components';

interface InviteUserFieldsProps {
  roles: RolesListResponse;
  defaultRoleId: number | null;
}

export function InviteUserFields({
  roles,
  defaultRoleId,
}: InviteUserFieldsProps) {
  const {
    values: { invites },
    dirty,
    isSubmitting,
  } = useFormikContext<InviteFormValues>();
  const nextId = useRef(INITIAL_INVITE_COUNT);

  // Preserve server errors after resetForm, then recheck duplicates when rows change.
  return (
    <FieldArray name="invites" validateOnChange={dirty}>
      {({ push, remove }) => (
        <div className={styles.fields}>
          {invites.map(({ id }, index) => {
            const emailName = `invites.${index}.email`;
            const roleName = `invites.${index}.roleId`;

            return (
              <div className={styles.row} key={id}>
                <FFormGroup
                  name={emailName}
                  label={intl.get('create_workspace.invite.email')}
                  helperText={null}
                  fastField
                >
                  <FInputGroup
                    name={emailName}
                    type="email"
                    dir="ltr"
                    fastField
                    autoFocus={id >= INITIAL_INVITE_COUNT}
                    disabled={isSubmitting}
                  />
                </FFormGroup>
                <FFormGroup
                  name={roleName}
                  label={intl.get('create_workspace.invite.role')}
                  helperText={null}
                  fastField
                >
                  <FSelect
                    name={roleName}
                    items={roles}
                    valueAccessor="id"
                    textAccessor="name"
                    fastField
                    filterable={false}
                    disabled={isSubmitting}
                    placeholder={intl.get(
                      'create_workspace.invite.select_role',
                    )}
                    popoverProps={{ minimal: true }}
                    buttonProps={{
                      id: roleName,
                      type: 'button',
                    }}
                  />
                </FFormGroup>
                <Button
                  type="button"
                  className={styles.remove}
                  aria-label={intl.get('create_workspace.invite.remove', {
                    number: index + 1,
                  })}
                  icon={<XIcon />}
                  minimal
                  disabled={isSubmitting || invites.length === 1}
                  onClick={() => remove(index)}
                />
                {[emailName, roleName].map((name) => (
                  <ErrorMessage key={name} name={name}>
                    {(message) => (
                      <div role="alert" className={styles.error}>
                        {message}
                      </div>
                    )}
                  </ErrorMessage>
                ))}
              </div>
            );
          })}
          <div className={styles.addAnother}>
            <Button
              type="button"
              className={styles.add}
              icon={<PlusIcon />}
              minimal
              small
              onClick={() =>
                push({ id: nextId.current++, email: '', roleId: defaultRoleId })
              }
              disabled={isSubmitting}
            >
              <T id="create_workspace.invite.add_another" />
            </Button>
          </div>
        </div>
      )}
    </FieldArray>
  );
}
