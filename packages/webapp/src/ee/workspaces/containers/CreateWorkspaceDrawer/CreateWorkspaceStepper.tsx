import { css } from '@emotion/css';
import React, { useState } from 'react';
import intl from 'react-intl-universal';
import BuildingWorkspaceStep from './BuildingWorkspaceStep';
import CreateWorkspaceForm, {
  type CreatedWorkspaceSubmitPayload,
} from './CreateWorkspaceForm';
import InviteUsersStep from './InviteUsersStep';
import { Stepper } from '@/components/Stepper';
import { NS } from '@/constants/classes';

interface CreateWorkspaceStepperProps {
  onClose: () => void;
}

const createWorkspaceStepperRootCss = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
`;

const createWorkspaceStepperItemsCss = css`
  --color-stepper-step-title-active-text: #215eb0;

  .${NS}-dark & {
    --color-stepper-step-title-active-text: var(--color-primary);
    --color-stepper-step-active-background: #2d72d2;
  }

  width: 100%;
  max-width: 700px;
  margin: 0 auto;
  flex-shrink: 0;
  padding-top: 24px;

  @media (max-width: 740px) {
    padding-inline: 16px;
    && {
      gap: 8px;
    }
  }

  @media (max-width: 480px) {
    font-size: 12px;
    > button {
      gap: 5px;
    }
  }
`;

const createWorkspaceStepperContentCss = css`
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  margin-top: 16px;
  margin-bottom: 0;

  > .${NS}-drawer-body {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
`;

export function CreateWorkspaceStepper({
  onClose,
}: CreateWorkspaceStepperProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [createdWorkspace, setCreatedWorkspace] =
    useState<CreatedWorkspaceSubmitPayload | null>(null);

  const handleWorkspaceCreated = (data: CreatedWorkspaceSubmitPayload) => {
    setCreatedWorkspace(data);
    setStepIndex(1);
  };

  const handleBuildingComplete = () => {
    setStepIndex(2);
  };

  return (
    <Stepper
      active={stepIndex}
      classNames={{
        root: createWorkspaceStepperRootCss,
        items: createWorkspaceStepperItemsCss,
        content: createWorkspaceStepperContentCss,
      }}
    >
      <Stepper.Step label={intl.get('create_workspace.steps.workspace')}>
        <CreateWorkspaceForm
          onSubmitting={handleWorkspaceCreated}
          onCancel={onClose}
        />
      </Stepper.Step>

      <Stepper.Step label={intl.get('create_workspace.steps.building')}>
        <BuildingWorkspaceStep
          jobId={createdWorkspace?.jobId}
          onComplete={handleBuildingComplete}
        />
      </Stepper.Step>

      <Stepper.Step label={intl.get('create_workspace.steps.invite')}>
        {createdWorkspace && (
          <InviteUsersStep
            organizationId={createdWorkspace.organizationId}
            workspaceName={createdWorkspace.name}
            onComplete={onClose}
          />
        )}
      </Stepper.Step>
    </Stepper>
  );
}
