import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { Features } from '@/common/types/Features';
import { ManualJournalAction } from '@/modules/ManualJournals/types/ManualJournals.types';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { RequireSubscriptionFeature } from '@/modules/Subscription/decorators/RequireSubscriptionFeature.decorator';
import { SubscriptionFeature } from '@/modules/Subscription/SubscriptionFeatures';
import { FeatureGuard } from '../FeatureGuard';
import { BulkDeleteManualJournalTemplates } from './commands/BulkDeleteManualJournalTemplates.service';
import { CreateManualJournalTemplate } from './commands/CreateManualJournalTemplate.service';
import { DeleteManualJournalTemplate } from './commands/DeleteManualJournalTemplate.service';
import { EditManualJournalTemplate } from './commands/EditManualJournalTemplate.service';
import {
  BulkDeleteManualJournalTemplatesDto,
  ManualJournalTemplateDto,
  ManualJournalTemplateResponseDto,
  ManualJournalTemplateSummaryDto,
} from './dtos/ManualJournalTemplate.dto';
import { GetManualJournalTemplate } from './queries/GetManualJournalTemplate.service';
import { GetManualJournalTemplates } from './queries/GetManualJournalTemplates.service';

@Controller('manual-journal-templates')
@ApiTags('Manual Journal Templates')
@ApiCommonHeaders()
@UseGuards(
  AuthorizationGuard,
  PermissionGuard,
  FeatureGuard(Features.MANUAL_JOURNAL_TEMPLATES),
)
@RequireSubscriptionFeature(SubscriptionFeature.ManualJournals)
export class ManualJournalTemplatesController {
  constructor(
    private readonly getTemplates: GetManualJournalTemplates,
    private readonly getTemplate: GetManualJournalTemplate,
    private readonly createTemplate: CreateManualJournalTemplate,
    private readonly editTemplate: EditManualJournalTemplate,
    private readonly deleteTemplate: DeleteManualJournalTemplate,
    private readonly bulkDeleteTemplates: BulkDeleteManualJournalTemplates,
  ) {}

  @Get()
  @RequirePermission(ManualJournalAction.View, AbilitySubject.ManualJournal)
  @ApiOkResponse({ type: [ManualJournalTemplateSummaryDto] })
  list(): Promise<ManualJournalTemplateSummaryDto[]> {
    return this.getTemplates.list();
  }

  @Get(':id')
  @RequirePermission(ManualJournalAction.View, AbilitySubject.ManualJournal)
  @ApiOkResponse({ type: ManualJournalTemplateResponseDto })
  get(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<ManualJournalTemplateResponseDto> {
    return this.getTemplate.get(id);
  }

  @Post()
  @RequirePermission(ManualJournalAction.Create, AbilitySubject.ManualJournal)
  @ApiCreatedResponse({ type: ManualJournalTemplateResponseDto })
  create(
    @Body() dto: ManualJournalTemplateDto,
  ): Promise<ManualJournalTemplateResponseDto> {
    return this.createTemplate.create(dto);
  }

  @Post('bulk-delete')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(ManualJournalAction.Delete, AbilitySubject.ManualJournal)
  @ApiNoContentResponse({ description: 'The matching templates were deleted.' })
  bulkDelete(
    @Body() { ids }: BulkDeleteManualJournalTemplatesDto,
  ): Promise<void> {
    return this.bulkDeleteTemplates.bulkDelete(ids);
  }

  @Put(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(ManualJournalAction.Edit, AbilitySubject.ManualJournal)
  @ApiNoContentResponse()
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ManualJournalTemplateDto,
  ): Promise<void> {
    return this.editTemplate.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(ManualJournalAction.Delete, AbilitySubject.ManualJournal)
  @ApiNoContentResponse()
  delete(@Param('id', ParseIntPipe) id: number): Promise<void> {
    return this.deleteTemplate.delete(id);
  }
}
