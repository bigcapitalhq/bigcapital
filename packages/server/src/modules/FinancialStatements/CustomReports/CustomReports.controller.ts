import type { Ability } from '@casl/ability';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { CustomReportsService } from './CustomReports.service';
import {
  CreateCustomReportDto,
  UpdateCustomReportDto,
  CustomReportDto,
} from './CustomReport.dto';

type RequestWithAbility = { ability: Ability };

@Controller('custom-reports')
@ApiTags('Custom reports')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard)
export class CustomReportsController {
  constructor(private readonly reports: CustomReportsService) {}

  /** List private and shared reports available to the caller. */
  @Get()
  @ApiOkResponse({ type: [CustomReportDto] })
  list(@Req() { ability }: RequestWithAbility) {
    return this.reports.list(ability);
  }

  /** Retrieve a saved report by tenant ID. */
  @Get(':id')
  @ApiOkResponse({ type: CustomReportDto })
  get(
    @Req() { ability }: RequestWithAbility,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.reports.get(ability, id);
  }

  /** Save a named configuration. */
  @Post()
  @ApiCreatedResponse({ type: CustomReportDto })
  create(
    @Req() { ability }: RequestWithAbility,
    @Body() input: CreateCustomReportDto,
  ) {
    return this.reports.create(ability, input);
  }

  /** Edit report details or replace the applied configuration. */
  @Patch(':id')
  @ApiOkResponse({ type: CustomReportDto })
  update(
    @Req() { ability }: RequestWithAbility,
    @Param('id', ParseIntPipe) id: number,
    @Body() input: UpdateCustomReportDto,
  ) {
    return this.reports.update(ability, id, input);
  }

  /** Delete the saved settings. */
  @Delete(':id')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(
    @Req() { ability }: RequestWithAbility,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.reports.remove(ability, id);
  }
}
