import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { I18nService } from 'nestjs-i18n';
import { ExpensesByCategoryService } from './ExpensesByCategory.service';
import { ExpensesByCategoryQueryDto } from './ExpensesByCategoryQuery.dto';
import {
  ExpensesByCategoryResponseDto,
  ExpensesByCategoryTableResponseDto,
} from './ExpensesByCategoryResponse.dto';
import { ExpensesByCategoryExportInjectable } from './ExpensesByCategoryExportInjectable';
import { ExpensesByCategoryTableInjectable } from './ExpensesByCategoryTableInjectable';
import { ReportsAction } from '../../types/Report.types';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AcceptType } from '@/constants/accept-type';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';

const CSV_CONTENT_TYPE = 'text/csv';
const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const RESPONSE_TYPES = [
  AcceptType.ApplicationJson,
  AcceptType.ApplicationJsonTable,
  AcceptType.ApplicationCsv,
  CSV_CONTENT_TYPE,
  AcceptType.ApplicationXlsx,
  XLSX_CONTENT_TYPE,
  AcceptType.ApplicationPdf,
];

@Controller('reports/expenses-by-category')
@ApiTags('Reports')
@ApiCommonHeaders()
@ApiExtraModels(
  ExpensesByCategoryResponseDto,
  ExpensesByCategoryTableResponseDto,
)
@UseGuards(AuthorizationGuard, PermissionGuard)
export class ExpensesByCategoryController {
  constructor(
    private readonly report: ExpensesByCategoryService,
    private readonly tableFormat: ExpensesByCategoryTableInjectable,
    private readonly exportFormat: ExpensesByCategoryExportInjectable,
    private readonly i18n: I18nService,
  ) {}

  @Get()
  @RequirePermission(
    ReportsAction.READ_EXPENSES_BY_CATEGORY,
    AbilitySubject.Report,
  )
  @ApiOperation({ summary: 'Get the expense summary by category' })
  @ApiProduces(...RESPONSE_TYPES)
  @ApiOkResponse({
    description: 'Expense Summary by Category',
    content: {
      [AcceptType.ApplicationJson]: {
        schema: { $ref: getSchemaPath(ExpensesByCategoryResponseDto) },
      },
      [AcceptType.ApplicationJsonTable]: {
        schema: { $ref: getSchemaPath(ExpensesByCategoryTableResponseDto) },
      },
      [CSV_CONTENT_TYPE]: { schema: { type: 'string' } },
      [XLSX_CONTENT_TYPE]: { schema: { type: 'string', format: 'binary' } },
      [AcceptType.ApplicationPdf]: {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  public async getExpensesByCategory(
    @Query() query: ExpensesByCategoryQueryDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.vary('Accept');
    res.vary('Accept-Language');

    switch (req.accepts(RESPONSE_TYPES)) {
      case AcceptType.ApplicationJsonTable: {
        const data = await this.tableFormat.table(query);
        res.type(AcceptType.ApplicationJsonTable);
        return data;
      }
      case AcceptType.ApplicationCsv:
      case CSV_CONTENT_TYPE: {
        const csv = await this.exportFormat.csv(query);
        res.attachment(this.exportFilename('csv')).send(csv);
        return;
      }
      case AcceptType.ApplicationXlsx:
      case XLSX_CONTENT_TYPE: {
        const xlsx = await this.exportFormat.xlsx(query);
        res.attachment(this.exportFilename('xlsx')).send(xlsx);
        return;
      }
      case AcceptType.ApplicationPdf: {
        const pdf = await this.exportFormat.pdf(query);
        res.setHeader(
          'Content-Disposition',
          `inline; filename="expenses-by-category.pdf"; filename*=UTF-8''${encodeURIComponent(this.exportFilename('pdf'))}`,
        );
        res.type(AcceptType.ApplicationPdf).send(pdf);
        return;
      }
      default:
        return this.report.getReport(query);
    }
  }

  private exportFilename(format: 'csv' | 'xlsx' | 'pdf'): string {
    return `${this.i18n.t('expenses_by_category.filename')}.${format}`;
  }
}
