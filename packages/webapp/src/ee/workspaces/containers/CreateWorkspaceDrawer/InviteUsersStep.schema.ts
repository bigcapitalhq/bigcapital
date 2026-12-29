import intl from 'react-intl-universal';
import * as Yup from 'yup';
import type { FormikErrors } from 'formik';

interface InviteRow {
  id: number;
  email: string;
  roleId: number | null;
}

export interface InviteFormValues {
  invites: InviteRow[];
}

const emailSchema = Yup.string().email();
export const INITIAL_INVITE_COUNT = 2;

export function getInitialInvites(roleId: number | null): InviteFormValues {
  return {
    invites: Array.from({ length: INITIAL_INVITE_COUNT }, (_, id) => ({
      id,
      email: '',
      roleId,
    })),
  };
}

export function validateInvites({
  invites,
}: InviteFormValues): FormikErrors<InviteFormValues> {
  const emails = new Set<string>();
  const errors = invites.map(({ email, roleId }): FormikErrors<InviteRow> => {
    const address = email.trim().toLowerCase();
    if (!address) return {};
    if (!emailSchema.isValidSync(address)) {
      return { email: intl.get('create_workspace.invite.invalid_email') };
    }
    if (emails.has(address)) {
      return { email: intl.get('create_workspace.invite.duplicate_email') };
    }
    emails.add(address);
    if (roleId == null) {
      return { roleId: intl.get('create_workspace.invite.role_required') };
    }
    return {};
  });

  return errors.some((error) => error.email || error.roleId)
    ? { invites: errors }
    : {};
}
