import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiConflictResponse,
  ApiUnprocessableEntityResponse,
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiQuery,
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
import { BankStatementDraftService } from './BankStatementDraft.service';
import { BankStatementRowsService } from './BankStatementRows.service';
import { BankStatementFilePipe } from './BankStatementFile.pipe';
import {
  BankStatementDraftDto,
  BankStatementDraftRowsDto,
} from './dtos/BankStatementDraft.dto';
import { BankStatementRowEditsDto } from './dtos/BankStatementRowEdits.dto';
import {
  BankStatementReceiptDto,
  PostBankStatementDto,
} from './dtos/PostBankStatement.dto';
import { PostBankStatementService } from './PostBankStatement.service';

@Controller('banking/accounts/:accountId/statement-imports')
@ApiTags('Bank Statement OCR Import')
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
@RequirePermission(CashflowAction.Create, AbilitySubject.Cashflow)
export class BankStatementDraftController {
  /** Provides a private workspace for each bank statement uploader. */
  constructor(
    private readonly drafts: BankStatementDraftService,
    private readonly rows: BankStatementRowsService,
    private readonly posting: PostBankStatementService,
  ) {}

  /** Queues a validated document and returns the draft to poll. */
  @Post()
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary: 'Upload a bank statement for background extraction.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiAcceptedResponse({ type: BankStatementDraftDto })
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @Param('accountId', ParseIntPipe) accountId: number,
    @UploadedFile(BankStatementFilePipe) file: Express.Multer.File,
  ) {
    return this.drafts.upload(accountId, file);
  }

  /** Lists the most recent drafts for this account, up to 50 at a time. */
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiQuery({
    name: 'before',
    required: false,
    type: Number,
    description: 'Return drafts older than this draft ID.',
  })
  @ApiOkResponse({ type: [BankStatementDraftDto] })
  list(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query('before', new ParseIntPipe({ optional: true })) before?: number,
  ) {
    return this.drafts.list(accountId, before);
  }

  /** Reports scan status and statement totals independently of the review table. */
  @Get(':importId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: BankStatementDraftDto })
  async status(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
  ) {
    return BankStatementDraftDto.from(
      await this.drafts.getOwned(accountId, importId),
    );
  }

  /** Serves the private original without exposing an object URL or using JSON serialization. */
  @Get(':importId/document')
  @ApiProduces('application/pdf', 'image/png', 'image/jpeg')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async document(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
    @Res() response: Response,
  ): Promise<void> {
    const { mimeType, buffer } = await this.drafts.document(
      accountId,
      importId,
    );
    response
      .set({
        'Content-Type': mimeType,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
        'Content-Security-Policy': 'sandbox',
      })
      .send(buffer);
  }

  /** Returns extracted cells and corrected values at the current revision. */
  @Get(':importId/rows')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: BankStatementDraftRowsDto })
  review(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
  ) {
    return this.drafts.review(accountId, importId);
  }

  /** Saves edits to a ready draft without creating bank transactions. */
  @Patch(':importId/rows')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: BankStatementDraftRowsDto })
  async save(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
    @Body() edits: BankStatementRowEditsDto,
  ) {
    await this.rows.save(accountId, importId, edits);
    return this.drafts.review(accountId, importId);
  }

  /** Posts the reviewed revision as a single uncategorized bank feed batch. */
  @Post(':importId/post')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Post reviewed statement rows and return the original receipt on retry.',
  })
  @ApiOkResponse({ type: BankStatementReceiptDto })
  @ApiConflictResponse({
    description: 'The revision, selection or draft status changed.',
  })
  @ApiUnprocessableEntityResponse({
    description: 'The selected rows or statement currency require review.',
  })
  post(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
    @Body() request: PostBankStatementDto,
  ) {
    return this.posting.post(accountId, importId, request);
  }

  /** Starts another scan of a failed statement using the same private original. */
  @Post(':importId/retry')
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiAcceptedResponse({ type: BankStatementDraftDto })
  retry(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
  ) {
    return this.drafts.retry(accountId, importId);
  }

  /** Discards review data and schedules cleanup if deletion cannot finish immediately. */
  @Delete(':importId')
  @HttpCode(204)
  @ApiNoContentResponse()
  async cancel(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Param('importId', ParseIntPipe) importId: number,
  ) {
    await this.drafts.cancel(await this.drafts.getOwned(accountId, importId));
  }
}
