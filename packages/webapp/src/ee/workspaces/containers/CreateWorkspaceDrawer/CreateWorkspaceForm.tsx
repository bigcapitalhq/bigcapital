import { Button, Classes, Intent } from '@blueprintjs/core';
import { x } from '@xstyled/emotion';
import { Form, Formik, type FormikHelpers } from 'formik';
import { ApiError } from 'openapi-typescript-fetch';
import { WorkspaceStepFooter } from './WorkspaceStepFooter';
import type { CreateWorkspaceResponse } from '@bigcapital/sdk-ts';
import { FormattedMessage as T } from '@/components';
import {
  getSetupOrganizationValidation,
  initialOrganizationValues,
  type SetupOrganizationFormValues,
} from '@/containers/Setup/SetupOrganization.schema';
import { SetupOrganizationFields } from '@/containers/Setup/SetupOrganizationForm';
import { useCreateWorkspace } from '@/ee/workspaces/hooks/query';

export type CreatedWorkspace = CreateWorkspaceResponse & { name: string };

interface CreateWorkspaceFormProps {
  onCreated: (workspace: CreatedWorkspace) => void;
  onCancel: () => void;
}

export default function CreateWorkspaceForm({
  onCreated,
  onCancel,
}: CreateWorkspaceFormProps) {
  const { mutateAsync: createWorkspace } = useCreateWorkspace();

  const handleSubmit = async (
    values: SetupOrganizationFormValues,
    { setErrors, setStatus }: FormikHelpers<SetupOrganizationFormValues>,
  ) => {
    setStatus(undefined);
    try {
      const workspace = await createWorkspace(values);
      onCreated({ ...workspace, name: values.name.trim() });
    } catch (error) {
      const errors = error instanceof ApiError && error.data?.errors;
      if (errors && typeof errors === 'object' && !Array.isArray(errors)) {
        setErrors(errors);
      } else {
        setStatus('an_unexpected_error_occurred');
      }
    }
  };

  return (
    <Formik<SetupOrganizationFormValues>
      validationSchema={getSetupOrganizationValidation()}
      initialValues={initialOrganizationValues}
      onSubmit={handleSubmit}
    >
      {({ isSubmitting, status }) => (
        <Form>
          <x.div flex={1} pt="22px" overflow="auto">
            <x.div maxWidth="600px" w="100%" mx="auto">
              <SetupOrganizationFields />
              <x.p fontSize={12} mb={6} className={Classes.TEXT_MUTED}>
                <T id="setup.organization.note_you_can_change_your_preferences" />
              </x.p>
              {status && (
                <div role="alert" className={Classes.INTENT_DANGER}>
                  <T id={status} />
                </div>
              )}
            </x.div>
          </x.div>
          <WorkspaceStepFooter>
            <Button type="button" onClick={onCancel} disabled={isSubmitting}>
              <T id="cancel" />
            </Button>
            <Button
              intent={Intent.PRIMARY}
              loading={isSubmitting}
              type="submit"
            >
              <T id="workspaces.create_workspace" />
            </Button>
          </WorkspaceStepFooter>
        </Form>
      )}
    </Formik>
  );
}
