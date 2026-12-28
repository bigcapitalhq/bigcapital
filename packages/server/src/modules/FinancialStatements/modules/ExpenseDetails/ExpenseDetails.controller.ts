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
import { ExpenseDetailsService } from './ExpenseDetails.service';
import { ExpenseDetailsQueryDto } from './ExpenseDetailsQuery.dto';
import {
  ExpenseDetailsResponseDto,
  ExpenseDetailsTableResponseDto,
} from './ExpenseDetailsResponse.dto';
import { ExpenseDetailsTableInjectable } from './ExpenseDetailsTableInjectable';
import { ExpenseDetailsCsvInjectable } from './ExpenseDetailsCsvInjectable';
import { ExpenseDetailsXlsxInjectable } from './ExpenseDetailsXlsxInjectable';
import { ExpenseDetailsPdfInjectable } from './ExpenseDetailsPdfInjectable';
import {
  CSV_CONTENT_TYPE,
  RESPONSE_TYPES,
  XLSX_CONTENT_TYPE,
} from './_constants';
import { ReportsAction } from '../../types/Report.types';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { AcceptType } from '@/constants/accept-type';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';

@Controller('reports/expense-details')
@ApiTags('Reports')
@ApiCommonHeaders()
@ApiExtraModels(ExpenseDetailsResponseDto, ExpenseDetailsTableResponseDto)
@UseGuards(AuthorizationGuard, PermissionGuard)
export class ExpenseDetailsController {
  /**
   * Connect the report, table and export services to the endpoint.
   */
  constructor(
    private readonly report: ExpenseDetailsService,
    private readonly tableFormat: ExpenseDetailsTableInjectable,
    private readonly csvFormat: ExpenseDetailsCsvInjectable,
    private readonly xlsxFormat: ExpenseDetailsXlsxInjectable,
    private readonly pdfFormat: ExpenseDetailsPdfInjectable,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Return expense details in the format requested by the Accept header.
   */
  @Get()
  @RequirePermission(ReportsAction.READ_EXPENSE_DETAILS, AbilitySubject.Report)
  @ApiOperation({ summary: 'Get the expense details report' })
  @ApiProduces(...RESPONSE_TYPES)
  @ApiOkResponse({
    description: 'Expense details report',
    content: {
      [AcceptType.ApplicationJson]: {
        schema: { $ref: getSchemaPath(ExpenseDetailsResponseDto) },
      },
      [AcceptType.ApplicationJsonTable]: {
        schema: { $ref: getSchemaPath(ExpenseDetailsTableResponseDto) },
      },
      [CSV_CONTENT_TYPE]: { schema: { type: 'string' } },
      [XLSX_CONTENT_TYPE]: { schema: { type: 'string', format: 'binary' } },
      [AcceptType.ApplicationPdf]: {
        schema: { type: 'string', format: 'binary' },
      },
    },
  })
  public async getExpenseDetails(
    @Query() query: ExpenseDetailsQueryDto,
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
        const csv = await this.csvFormat.csv(query);
        res.attachment(this.exportFilename('csv')).send(csv);
        return;
      }
      case AcceptType.ApplicationXlsx:
      case XLSX_CONTENT_TYPE: {
        const xlsx = await this.xlsxFormat.xlsx(query);
        res.attachment(this.exportFilename('xlsx')).send(xlsx);
        return;
      }
      case AcceptType.ApplicationPdf: {
        const pdf = await this.pdfFormat.pdf(query);
        res.setHeader(
          'Content-Disposition',
          `inline; filename="expense-details.pdf"; filename*=UTF-8''${encodeURIComponent(this.exportFilename('pdf'))}`,
        );
        res.type(AcceptType.ApplicationPdf).send(pdf);
        return;
      }
      default:
        return this.report.getReport(query);
    }
  }

  /**
   * Build the localized download name for the selected file format.
   */
  private exportFilename(format: 'csv' | 'xlsx' | 'pdf'): string {
    return `${this.i18n.t('expense_details.filename')}.${format}`;
  }
}
