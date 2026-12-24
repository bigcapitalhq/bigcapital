import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import type { IWorkspaceCreatedEventPayload } from '@/modules/EE/Workspaces/Workspaces.types';
import type { IAcceptInviteEventPayload } from '@/modules/UsersModule/Users.types';
import { runAfterTransaction } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { EventTrackerService } from '../EventTracker.service';
import { WORKFLOW_EVENT, type WorkflowPayload } from '../workflow-events';

@Injectable()
export class WorkflowEventsTracker {
  /** Share the application's tracking configuration and preview suppression. */
  constructor(private readonly tracker: EventTrackerService) {}

  /** Publish only committed activity, using the verified owner for automated workflows. */
  @OnEvent(WORKFLOW_EVENT)
  onWorkflow({ trx, tenantId, ...message }: WorkflowPayload) {
    if (tenantId == null) {
      return this.tracker.trackEventAfterCommit(trx, message);
    }
    runAfterTransaction(
      trx,
      /** Keep the system identity even if the job used a member to authorize its writes. */
      () => this.tracker.trackEventForTenant(tenantId, message),
    );
  }

  /** Count the initial invitation after both the tenant and system records exist. */
  @OnEvent(events.inviteUser.sendInviteTenantSynced)
  onInvited() {
    return this.tracker.trackEvent({ event: 'User invited' });
  }

  /** Attribute the new membership to the accepted invitation's workspace. */
  @OnEvent(events.inviteUser.acceptInvite)
  onAccepted({ inviteToken, user }: IAcceptInviteEventPayload) {
    const tenantId = inviteToken.tenantId;
    this.tracker.trackEventForIdentity({
      event: 'Invitation accepted',
      distinctId: this.tracker.getDistinctId(tenantId, user.id),
      properties: { tenantId, userId: user.id },
    });
  }

  /** Use the workspace that was just created even when another one is currently active. */
  @OnEvent(events.workspace.created)
  onWorkspaceCreated({ tenantId, userId }: IWorkspaceCreatedEventPayload) {
    this.tracker.trackEventForIdentity({
      event: 'Workspace created',
      distinctId: this.tracker.getDistinctId(tenantId, userId),
      properties: { tenantId, userId },
    });
  }
}
