import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ClsService } from 'nestjs-cls';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { Features } from '@/common/types/Features';
import { FeatureGuard } from '@/modules/EE/FeatureGuard';
import { SkipSubscriptionCheck } from '@/modules/Subscription/decorators/SkipSubscriptionCheck.decorator';
import { IgnoreUserVerifiedRoute } from '@/modules/Auth/guards/EnsureUserVerified.guard';
import { IgnoreTenantInitializedRoute } from '@/modules/Tenancy/EnsureTenantIsInitialized.guard';
import { IgnoreTenantSeededRoute } from '@/modules/Tenancy/EnsureTenantIsSeeded.guards';
import { IgnoreTenantModelsInitialize } from '@/modules/Tenancy/TenancyInitializeModels.guard';
import { CreateWorkspaceService } from './commands/CreateWorkspace.service';
import { DeleteWorkspaceService } from './commands/DeleteWorkspace.service';
import { DeleteWorkspaceJobService } from './commands/DeleteWorkspaceJob.service';
import { InactivateWorkspaceService } from './commands/InactivateWorkspace.service';
import { SetDefaultWorkspaceService } from './commands/SetDefaultWorkspace.service';
import { GetWorkspacesService } from './queries/GetWorkspaces.service';
import { GetWorkspaceBuildJobService } from './queries/GetWorkspaceBuildJob.service';
import { CreateWorkspaceDto } from './dtos/CreateWorkspace.dto';
import { SetDefaultWorkspaceDto } from './dtos/SetDefaultWorkspace.dto';
import {
  CreateWorkspaceResponseDto,
  WorkspaceDto,
} from './dtos/WorkspaceResponse.dto';
import { WorkspaceBuildJobResponseDto } from './dtos/WorkspaceBuildJobResponse.dto';
import { ServiceError } from '@/modules/Items/ServiceError';
import { WorkspacesError } from './Workspaces.constants';

@ApiTags('Workspaces')
@Controller('workspaces')
@ApiCommonHeaders()
@UseGuards(FeatureGuard(Features.WORKSPACES))
@ApiExtraModels(
  WorkspaceDto,
  CreateWorkspaceResponseDto,
  WorkspaceBuildJobResponseDto,
)
export class WorkspacesController {
  constructor(
    private readonly createWorkspaceService: CreateWorkspaceService,
    private readonly deleteWorkspaceService: DeleteWorkspaceService,
    private readonly deleteWorkspaceJobService: DeleteWorkspaceJobService,
    private readonly inactivateWorkspaceService: InactivateWorkspaceService,
    private readonly setDefaultWorkspaceService: SetDefaultWorkspaceService,
    private readonly getWorkspacesService: GetWorkspacesService,
    private readonly getWorkspaceBuildJobService: GetWorkspaceBuildJobService,
    private readonly cls: ClsService,
  ) {}

  /**
   * Lists all organizations the authenticated user belongs to.
   * The current organization determines access to workspaces.
   */
  @Get()
  @IgnoreUserVerifiedRoute()
  @ApiOperation({
    summary: 'List workspaces the authenticated user belongs to',
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the list of workspaces',
    schema: {
      type: 'array',
      items: { $ref: getSchemaPath(WorkspaceDto) },
    },
  })
  async listWorkspaces(
    @Query('includeInactive') includeInactive?: string,
    @Query('currentOrganizationId') currentOrganizationId?: string,
  ): Promise<WorkspaceDto[]> {
    const userId = this.cls.get<number>('userId');
    return this.getWorkspacesService.getWorkspaces(
      userId,
      includeInactive === 'true',
      currentOrganizationId,
    );
  }

  /**
   * Creates a new workspace (organization) for the authenticated user.
   * The organization database is built asynchronously via a background job.
   * The current organization determines access to additional workspaces.
   */
  @Post()
  // Each new workspace has its own subscription independent of the current one.
  @SkipSubscriptionCheck()
  @IgnoreUserVerifiedRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Create a new workspace' })
  @ApiResponse({
    status: 200,
    description: 'Returns the created workspace details',
    schema: {
      $ref: getSchemaPath(CreateWorkspaceResponseDto),
    },
  })
  async createWorkspace(
    @Body() dto: CreateWorkspaceDto,
  ): Promise<CreateWorkspaceResponseDto> {
    const userId = this.cls.get<number>('userId');
    return this.createWorkspaceService.createWorkspace(userId, dto);
  }

  /**
   * Deletes a workspace. Only the workspace owner is permitted to delete it.
   * The deletion runs asynchronously via a background job.
   * The header identifies the current organization and the path identifies the target.
   */
  @Delete(':organizationId')
  @IgnoreTenantInitializedRoute()
  @IgnoreTenantSeededRoute()
  @IgnoreTenantModelsInitialize()
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a workspace (owner only)' })
  @ApiResponse({
    status: 200,
    description: 'Workspace deletion initiated successfully',
    schema: {
      properties: {
        jobId: { type: 'string' },
        organizationId: { type: 'string' },
      },
    },
  })
  async deleteWorkspace(
    @Param('organizationId') organizationId: string,
  ): Promise<{ jobId: string | number; organizationId: string }> {
    const userId = this.cls.get<number>('userId');
    const currentOrganizationId = this.cls.get<string>('organizationId');

    if (organizationId === currentOrganizationId) {
      throw new ServiceError(
        WorkspacesError.CANNOT_DELETE_CURRENT_ORGANIZATION,
        'Cannot delete the current organization',
      );
    }
    return this.deleteWorkspaceJobService.initiateDelete(
      userId,
      organizationId,
    );
  }

  /**
   * Inactivates a workspace. Only the workspace owner is permitted to inactivate it.
   * When inactivated, no one can sign in to the workspace until it's reactivated.
   * The header identifies the current organization and the path identifies the target.
   */
  @Put(':organizationId/inactivate')
  @IgnoreTenantInitializedRoute()
  @IgnoreTenantSeededRoute()
  @IgnoreTenantModelsInitialize()
  @HttpCode(200)
  @ApiOperation({ summary: 'Inactivate a workspace (owner only)' })
  @ApiResponse({
    status: 200,
    description: 'Workspace inactivated successfully',
  })
  async inactivateWorkspace(
    @Param('organizationId') organizationId: string,
  ): Promise<void> {
    const userId = this.cls.get<number>('userId');
    return this.inactivateWorkspaceService.inactivateWorkspace(
      userId,
      organizationId,
    );
  }

  /**
   * Reactivates a workspace. Only the workspace owner is permitted to reactivate it.
   * Once reactivated, users can sign in again.
   * The header identifies the current organization and the path identifies the target.
   */
  @Put(':organizationId/activate')
  @IgnoreTenantInitializedRoute()
  @IgnoreTenantSeededRoute()
  @IgnoreTenantModelsInitialize()
  @HttpCode(200)
  @ApiOperation({ summary: 'Reactivate a workspace (owner only)' })
  @ApiResponse({
    status: 200,
    description: 'Workspace reactivated successfully',
  })
  async activateWorkspace(
    @Param('organizationId') organizationId: string,
  ): Promise<void> {
    const userId = this.cls.get<number>('userId');
    return this.inactivateWorkspaceService.activateWorkspace(
      userId,
      organizationId,
    );
  }

  /**
   * Polls the build job status for a workspace being provisioned.
   * The current organization determines access to workspaces.
   */
  @Get('build/:buildJobId')
  @ApiOperation({ summary: 'Get workspace build job status' })
  @ApiResponse({
    status: 200,
    description: 'Returns the workspace build job details',
    schema: {
      $ref: getSchemaPath(WorkspaceBuildJobResponseDto),
    },
  })
  async buildJobStatus(
    @Param('buildJobId') buildJobId: string,
  ): Promise<WorkspaceBuildJobResponseDto> {
    const userId = this.cls.get<number>('userId');
    return this.getWorkspaceBuildJobService.getJobDetails(buildJobId, userId);
  }

  /**
   * Sets the given organization as the user's default workspace.
   * The current organization determines access to workspaces.
   */
  @Put('default')
  // The default workspace is a user preference independent of the current subscription.
  @SkipSubscriptionCheck()
  @IgnoreUserVerifiedRoute()
  @HttpCode(200)
  @ApiOperation({ summary: 'Set default workspace' })
  @ApiResponse({
    status: 200,
    description: 'Default workspace set successfully',
  })
  async setDefaultWorkspace(
    @Body() dto: SetDefaultWorkspaceDto,
  ): Promise<void> {
    const userId = this.cls.get<number>('userId');
    return this.setDefaultWorkspaceService.setDefaultWorkspace(
      userId,
      dto.organizationId,
    );
  }
}
