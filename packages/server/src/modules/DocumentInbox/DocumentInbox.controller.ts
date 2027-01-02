import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import {
  DocumentInboxDto,
  InboxActionResultDto,
  InboxSelectionDto,
  InboxSettingsDto,
  ReceivedMessagesDto,
  ReceivedMessagesQueryDto,
  UpdateInboxAddressDto,
  VerifyInboxDto,
} from './DocumentInbox.dto';
import { InboxAccess } from './InboxAccess.service';
import { InboxReview } from './InboxReview.service';
import { InboxSettings } from './InboxSettings.service';

@ApiTags('Document inbox')
@ApiCommonHeaders()
@UseGuards(InboxAccess)
@Controller('document-inbox')
export class DocumentInboxController {
  /** Restrict every inbox operation to the current user and workspace. */
  constructor(
    private readonly settings: InboxSettings,
    private readonly review: InboxReview,
  ) {}

  /** Report inbox settings and file counts without creating an address. */
  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: DocumentInboxDto })
  summary() {
    return this.review.summary();
  }

  /** Assign a new personal address on first use. */
  @Post('address')
  @HttpCode(204)
  @ApiNoContentResponse()
  create() {
    return this.settings.create();
  }

  /** Rename only the signed-in member's address prefix, preserving the private suffix. */
  @Patch('address')
  @HttpCode(204)
  @ApiNoContentResponse()
  updateAddress(@Body() body: UpdateInboxAddressDto) {
    return this.settings.updatePrefix(body.prefix);
  }

  /** Disable, enable or rotate the address or turn off automatic filing. */
  @Patch('settings')
  @HttpCode(204)
  @ApiNoContentResponse()
  update(@Body() body: InboxSettingsDto) {
    return this.settings.update(body.action);
  }

  /** Send a single-use code to the current account address. */
  @Post('verification')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 3600000 } })
  @ApiNoContentResponse()
  sendCode() {
    return this.settings.sendCode();
  }

  /** Enable automatic filing only after the user proves control of the mailbox. */
  @Post('verify')
  @HttpCode(204)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiNoContentResponse()
  verify(@Body() body: VerifyInboxDto) {
    return this.settings.verify(body.code);
  }

  /** List recent messages and the outcome for each attachment. */
  @Get('messages')
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: ReceivedMessagesDto })
  messages(@Query() query: ReceivedMessagesQueryDto) {
    return this.review.list(query);
  }

  /** Stream clean pending files without generating a public download link. */
  @Get('files/:id/preview')
  @ApiProduces('application/pdf', 'image/png', 'image/jpeg')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  async preview(
    @Param('id', ParseIntPipe) id: number,
    @Res() response: Response,
  ): Promise<void> {
    const { mimeType, bytes } = await this.review.preview(id);
    response
      .set({
        'Content-Type': mimeType,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': 'sandbox',
        'Content-Disposition': 'inline',
      })
      .send(bytes);
  }

  /** Requeue a failed attachment for a new scan. */
  @Post('files/:id/retry')
  @HttpCode(204)
  @ApiNoContentResponse()
  retry(@Param('id', ParseIntPipe) id: number) {
    return this.review.retry(id);
  }

  /** Add selected files to the shared Documents library. */
  @Post('submit')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: [InboxActionResultDto] })
  submit(@Body() body: InboxSelectionDto) {
    return this.review.act(body.fileIds, 'submit');
  }

  /** Discard selected private items without affecting shared documents. */
  @Post('discard')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ type: [InboxActionResultDto] })
  discard(@Body() body: InboxSelectionDto) {
    return this.review.act(body.fileIds, 'discard');
  }
}
