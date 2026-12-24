import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Scope } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Job } from 'bullmq';
import { ClsService, UseCls } from 'nestjs-cls';
import { events } from '@/common/events/events';
import {
  IOrganizationSetupFailedEventPayload,
  OrganizationBuildQueue,
  OrganizationBuildQueueJobPayload,
} from '../Organization.types';
import { BuildOrganizationService } from '../commands/BuildOrganization.service';

@Processor({
  name: OrganizationBuildQueue,
  scope: Scope.REQUEST,
})
export class OrganizationBuildProcessor extends WorkerHost {
  constructor(
    private readonly organizationBuildService: BuildOrganizationService,
    private readonly clsService: ClsService,
    private readonly eventEmitter: EventEmitter2,
  ) {
    super();
  }

  @UseCls()
  async process(job: Job<OrganizationBuildQueueJobPayload>) {
    console.log('Processing organization build job:', job.id);

    this.clsService.set('organizationId', job.data.organizationId);
    this.clsService.set('userId', job.data.userId);

    // Mark as building INSIDE the job - ensures it only happens when job actually runs
    await this.organizationBuildService.markAsBuilding(job.id!);

    try {
      await this.organizationBuildService.build(job.data.buildDto);
    } catch (e) {
      // Unlock build status of the tenant.
      await this.organizationBuildService.revertBuildRunJob();

      // Triggers the organization setup failed event.
      try {
        await this.eventEmitter.emitAsync(events.organization.setupFailed, {
          tenantId: job.data.tenantId,
          organizationId: job.data.organizationId,
          userId: job.data.userId,
          errorName: e instanceof Error ? e.name : 'UnknownError',
        } as IOrganizationSetupFailedEventPayload);
      } catch (_trackingError) {
        // Tracking must never hide the original build error.
      }
      console.error('Error processing organization build job:', e);
      throw e; // Re-throw to mark job as failed
    }
  }
}
