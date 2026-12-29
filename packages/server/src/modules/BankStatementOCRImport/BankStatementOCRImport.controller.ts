import {
  Controller,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { CashflowAction } from '@/modules/BankingTransactions/types/BankingTransactions.types';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { BankStatementFilePipe } from './BankStatementFile.pipe';
import { BankStatementOCRImportService } from './BankStatementOCRImport.service';
import { BankStatementOCRPreviewDto } from './dtos/BankStatementOCRPreview.dto';

@Controller('banking/accounts/:accountId/statement-imports')
@ApiTags('Bank Statement OCR Import')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
export class BankStatementOCRImportController {
  /** Routes authenticated statement uploads to the extraction service. */
  constructor(private readonly statements: BankStatementOCRImportService) {}

  /** Previews a single statement and stops pending extraction when the caller disconnects. */
  @Post('extract')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequirePermission(CashflowAction.Create, AbilitySubject.Cashflow)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Extract a PDF, JPEG or PNG bank statement for review without posting it.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: BankStatementOCRPreviewDto })
  @UseInterceptors(FileInterceptor('file'))
  public async extract(
    @Param('accountId', ParseIntPipe) accountId: number,
    @UploadedFile(BankStatementFilePipe) file: Express.Multer.File,
    @Res({ passthrough: true }) response: Response,
  ): Promise<BankStatementOCRPreviewDto> {
    const disconnect = new AbortController();
    /** Cancel outstanding provider work if the HTTP connection closes early. */
    const abort = () => disconnect.abort();
    response.once('close', abort);
    try {
      return await this.statements.extract(accountId, file, disconnect.signal);
    } finally {
      response.off('close', abort);
    }
  }
}
