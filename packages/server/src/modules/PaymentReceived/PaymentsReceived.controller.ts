import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import type { Knex } from 'knex';
import {
  Idempotent,
  IdempotencyTransaction,
} from '@/modules/Idempotency/Idempotency.decorator';
import { Response } from 'express';
import {
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { PaymentReceivesApplication } from './PaymentReceived.application';
import { PaymentReceiveMailOptsDTO } from './types/PaymentReceived.types';
import { GetPaymentsReceivedQueryDto } from './dtos/GetPaymentsReceivedQuery.dto';
import {
  CreatePaymentReceivedDto,
  EditPaymentReceivedDto,
} from './dtos/PaymentReceived.dto';
import { AcceptType } from '@/constants/accept-type';
import { attachmentContentDisposition } from '@/utils/attachment-content-disposition';
import { PaymentReceivedResponseDto } from './dtos/PaymentReceivedResponse.dto';
import { PaginatedResponseDto } from '@/common/dtos/PaginatedResults.dto';
import { PaymentReceivedStateResponseDto } from './dtos/PaymentReceivedStateResponse.dto';
import { PaymentReceivedHtmlContentResponseDto } from './dtos/PaymentReceivedHtmlResponse.dto';
import { PaymentReceiveEditPageResponseDto } from './dtos/PaymentReceiveEditPageResponse.dto';
import { PaymentReceiveMailOptsDto } from './dtos/PaymentReceiveMailOpts.dto';
import { PaymentReceiveMailStateResponseDto } from './dtos/PaymentReceiveMailStateResponse.dto';
import { PaymentReceiveMailResponseDto } from './dtos/PaymentReceiveMailResponse.dto';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import {
  BulkDeleteDto,
  ValidateBulkDeleteResponseDto,
} from '@/common/dtos/BulkDelete.dto';
import { SmsNotificationDetailsResponseDto } from '@/common/dtos/SmsNotificationDetailsResponse.dto';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { PaymentReceiveAction } from './types/PaymentReceived.types';
import { SmsNotificationsFeatureGuard } from '../SMS/SmsNotificationsFeatureGuard';

@Controller('payments-received')
@ApiTags('Payments Received')
@ApiExtraModels(PaymentReceivedResponseDto)
@ApiExtraModels(PaginatedResponseDto)
@ApiExtraModels(PaymentReceivedStateResponseDto)
@ApiExtraModels(PaymentReceivedHtmlContentResponseDto)
@ApiExtraModels(PaymentReceiveEditPageResponseDto)
@ApiExtraModels(PaymentReceiveMailOptsDto)
@ApiExtraModels(PaymentReceiveMailStateResponseDto)
@ApiExtraModels(PaymentReceiveMailResponseDto)
@ApiExtraModels(ValidateBulkDeleteResponseDto)
@ApiExtraModels(SmsNotificationDetailsResponseDto)
@ApiCommonHeaders()
@UseGuards(AuthorizationGuard, PermissionGuard)
export class PaymentReceivesController {
  constructor(
    private readonly eventPublisher: EventEmitter2,
    private paymentReceivesApplication: PaymentReceivesApplication,
  ) {}

  @Post(':id/mail')
  @RequirePermission(PaymentReceiveAction.Edit, AbilitySubject.PaymentReceive)
  @HttpCode(200)
  @ApiBody({
    description: 'The payment receive mail options',
    type: PaymentReceiveMailOptsDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The payment receive mail has been successfully sent.',
    schema: { $ref: getSchemaPath(PaymentReceiveMailResponseDto) },
  })
  public sendPaymentReceiveMail(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
    @Body() messageOpts: PaymentReceiveMailOptsDTO,
  ) {
    return this.paymentReceivesApplication.notifyPaymentByMail(
      paymentReceiveId,
      messageOpts,
    );
  }

  @Get(':id/edit-page')
  @ApiResponse({
    status: 200,
    description: 'The payment received edit page data.',
    schema: { $ref: getSchemaPath(PaymentReceiveEditPageResponseDto) },
  })
  public getPaymentReceiveEditPage(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
  ) {
    return this.paymentReceivesApplication.getPaymentReceivedEditPage(
      paymentReceiveId,
    );
  }

  @Get(':id/mail')
  @RequirePermission(PaymentReceiveAction.View, AbilitySubject.PaymentReceive)
  @ApiResponse({
    status: 200,
    description:
      'The payment receive mail options have been successfully retrieved.',
    schema: { $ref: getSchemaPath(PaymentReceiveMailStateResponseDto) },
  })
  public getPaymentReceiveMailOptions(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
  ) {
    return this.paymentReceivesApplication.getPaymentMailOptions(
      paymentReceiveId,
    );
  }

  @Post()
  @Idempotent()
  @RequirePermission(PaymentReceiveAction.Create, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Create a new payment received.' })
  @ApiResponse({ status: 201 })
  public createPaymentReceived(
    @Body() paymentReceiveDTO: CreatePaymentReceivedDto,
    @IdempotencyTransaction() trx?: Knex.Transaction,
  ) {
    return this.paymentReceivesApplication.createPaymentReceived(
      paymentReceiveDTO,
      trx,
    );
  }

  @Put(':id')
  @RequirePermission(PaymentReceiveAction.Edit, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Edit the given payment received.' })
  public editPaymentReceive(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
    @Body() paymentReceiveDTO: EditPaymentReceivedDto,
  ) {
    return this.paymentReceivesApplication.editPaymentReceive(
      paymentReceiveId,
      paymentReceiveDTO,
    );
  }

  @Delete(':id')
  @RequirePermission(PaymentReceiveAction.Delete, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Delete the given payment received.' })
  public deletePaymentReceive(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
  ) {
    return this.paymentReceivesApplication.deletePaymentReceive(
      paymentReceiveId,
    );
  }

  @Get()
  @RequirePermission(PaymentReceiveAction.View, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Retrieves the payment received list.' })
  @ApiResponse({
    status: 200,
    description: 'The payment received has been retrieved successfully.',
    schema: {
      allOf: [
        { $ref: getSchemaPath(PaginatedResponseDto) },
        {
          properties: {
            data: {
              type: 'array',
              items: { $ref: getSchemaPath(PaymentReceivedResponseDto) },
            },
          },
        },
      ],
    },
  })
  public getPaymentsReceived(@Query() filterDTO: GetPaymentsReceivedQueryDto) {
    return this.paymentReceivesApplication.getPaymentsReceived(filterDTO);
  }

  @Post('validate-bulk-delete')
  @RequirePermission(PaymentReceiveAction.Delete, AbilitySubject.PaymentReceive)
  @ApiOperation({
    summary:
      'Validates which payments received can be deleted and returns the results.',
  })
  @ApiResponse({
    status: 200,
    description:
      'Validation completed with counts and IDs of deletable and non-deletable payments received.',
    schema: {
      $ref: getSchemaPath(ValidateBulkDeleteResponseDto),
    },
  })
  public validateBulkDeletePaymentsReceived(
    @Body() bulkDeleteDto: BulkDeleteDto,
  ): Promise<ValidateBulkDeleteResponseDto> {
    return this.paymentReceivesApplication.validateBulkDeletePaymentReceives(
      bulkDeleteDto.ids,
    );
  }

  @Post('bulk-delete')
  @RequirePermission(PaymentReceiveAction.Delete, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Deletes multiple payments received.' })
  @ApiResponse({
    status: 200,
    description: 'Payments received deleted successfully.',
  })
  public bulkDeletePaymentsReceived(@Body() bulkDeleteDto: BulkDeleteDto) {
    return this.paymentReceivesApplication.bulkDeletePaymentReceives(
      bulkDeleteDto.ids,
      { skipUndeletable: bulkDeleteDto.skipUndeletable ?? false },
    );
  }

  @Get('state')
  @RequirePermission(PaymentReceiveAction.View, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Retrieves the payment received state.' })
  @ApiResponse({
    status: 200,
    description: 'The payment received state has been successfully retrieved.',
    schema: {
      $ref: getSchemaPath(PaymentReceivedStateResponseDto),
    },
  })
  public getPaymentReceivedState() {
    return this.paymentReceivesApplication.getPaymentReceivedState();
  }

  @Get(':id/invoices')
  @RequirePermission(PaymentReceiveAction.View, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Retrieves the payment received invoices.' })
  @ApiResponse({
    status: 200,
    description:
      'The payment received invoices have been successfully retrieved.',
  })
  public getPaymentReceiveInvoices(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
  ) {
    return this.paymentReceivesApplication.getPaymentReceiveInvoices(
      paymentReceiveId,
    );
  }

  @Post(':id/notify-by-sms')
  @UseGuards(SmsNotificationsFeatureGuard)
  @RequirePermission(
    PaymentReceiveAction.NotifyBySms,
    AbilitySubject.PaymentReceive,
  )
  @HttpCode(200)
  @ApiOperation({ summary: 'Notify the given payment received by SMS.' })
  @ApiResponse({
    status: 200,
    description: 'The payment received has been notified by SMS.',
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: Number,
    description: 'The payment received id',
  })
  public notifyPaymentReceiveBySms(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
  ) {
    return this.paymentReceivesApplication.notifyPaymentReceiveBySms(
      paymentReceiveId,
    );
  }

  @Get(':id/sms-details')
  @UseGuards(SmsNotificationsFeatureGuard)
  @RequirePermission(PaymentReceiveAction.View, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Retrieves the payment received SMS details.' })
  @ApiResponse({
    status: 200,
    description: 'The payment received SMS details have been retrieved.',
    schema: { $ref: getSchemaPath(SmsNotificationDetailsResponseDto) },
  })
  @ApiParam({
    name: 'id',
    required: true,
    type: Number,
    description: 'The payment received id',
  })
  public getPaymentReceiveSmsDetails(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
  ) {
    return this.paymentReceivesApplication.getPaymentReceiveSmsDetails(
      paymentReceiveId,
    );
  }

  /** Retrieves the payment in the requested JSON, HTML or PDF format. */
  @Get(':id')
  @RequirePermission(PaymentReceiveAction.View, AbilitySubject.PaymentReceive)
  @ApiOperation({ summary: 'Retrieves the payment received details.' })
  @ApiResponse({
    status: 200,
    description:
      'The payment received details have been successfully retrieved.',
    content: {
      'application/json': {
        schema: {
          $ref: getSchemaPath(PaymentReceivedResponseDto),
        },
      },
      'application/json+html': {
        schema: {
          $ref: getSchemaPath(PaymentReceivedHtmlContentResponseDto),
        },
      },
    },
  })
  public async getPaymentReceive(
    @Param('id', ParseIntPipe) paymentReceiveId: number,
    @Headers('accept') acceptHeader: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (acceptHeader?.includes(AcceptType.ApplicationPdf)) {
      const [pdfContent, filename] =
        await this.paymentReceivesApplication.getPaymentReceivePdf(
          paymentReceiveId,
        );
      res.set({
        'Content-Type': 'application/pdf',
        'Content-Length': pdfContent.length,
        'Content-Disposition': attachmentContentDisposition(filename),
      });
      res.send(pdfContent);
    } else if (acceptHeader?.includes(AcceptType.ApplicationTextHtml)) {
      const htmlContent =
        await this.paymentReceivesApplication.getPaymentReceivedHtml(
          paymentReceiveId,
        );
      return { htmlContent };
    } else {
      const result =
        await this.paymentReceivesApplication.getPaymentReceive(
          paymentReceiveId,
        );
      await this.eventPublisher.emitAsync(events.paymentReceive.onViewed, {});
      return result;
    }
  }
}
