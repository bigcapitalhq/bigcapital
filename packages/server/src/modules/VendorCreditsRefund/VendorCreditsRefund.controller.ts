import type { Knex } from 'knex';
import {
  Idempotent,
  IdempotencyTransaction,
} from '@/modules/Idempotency/Idempotency.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { VendorCreditsRefundApplication } from './VendorCreditsRefund.application';
import { RefundVendorCredit } from './models/RefundVendorCredit';
import {
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { RefundVendorCreditDto } from './dtos/RefundVendorCredit.dto';
import { RefundVendorCreditResponseDto } from './dtos/RefundVendorCreditResponse.dto';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { VendorCreditAction } from '../VendorCredit/types/VendorCredit.types';

@Controller('vendor-credits')
@ApiTags('Vendor Credits Refunds')
@ApiCommonHeaders()
@ApiExtraModels(RefundVendorCreditResponseDto)
@UseGuards(AuthorizationGuard, PermissionGuard)
export class VendorCreditsRefundController {
  constructor(
    private readonly vendorCreditsRefundApplication: VendorCreditsRefundApplication,
  ) {}

  /**
   * Retrieve a single refund vendor credit transaction by id.
   * @param {number} refundCreditId
   * @returns {Promise<IRefundVendorCreditPOJO>}
   */
  @Get('refunds/:refundCreditId')
  @RequirePermission(VendorCreditAction.View, AbilitySubject.VendorCredit)
  @ApiOperation({
    summary: 'Retrieve a refund vendor credit transaction by id.',
  })
  @ApiResponse({
    status: 200,
    description:
      'The refund vendor credit transaction has been successfully retrieved.',
    schema: {
      $ref: getSchemaPath(RefundVendorCreditResponseDto),
    },
  })
  public getRefundVendorCreditTransaction(
    @Param('refundCreditId') refundCreditId: string,
  ) {
    return this.vendorCreditsRefundApplication.getRefundVendorCreditTransaction(
      Number(refundCreditId),
    );
  }

  /**
   * Retrieve the vendor credit refunds graph.
   * @param {number} vendorCreditId - Vendor credit id.
   * @returns {Promise<IRefundVendorCreditPOJO[]>}
   */
  @Get(':vendorCreditId/refund')
  @RequirePermission(VendorCreditAction.View, AbilitySubject.VendorCredit)
  @ApiOperation({ summary: 'Retrieve the vendor credit refunds graph.' })
  @ApiResponse({
    status: 200,
    description: 'The vendor credit refunds have been successfully retrieved.',
    schema: {
      type: 'array',
      items: { $ref: getSchemaPath(RefundVendorCreditResponseDto) },
    },
  })
  public getVendorCreditRefunds(
    @Param('vendorCreditId') vendorCreditId: string,
  ) {
    return this.vendorCreditsRefundApplication.getVendorCreditRefunds(
      Number(vendorCreditId),
    );
  }

  /**
   * Creates a refund vendor credit.
   * @param {number} vendorCreditId
   * @param {IRefundVendorCreditDTO} refundVendorCreditDTO
   * @returns {Promise<RefundVendorCredit>}
   */
  @Post(':vendorCreditId/refund')
  @Idempotent()
  @RequirePermission(VendorCreditAction.Refund, AbilitySubject.VendorCredit)
  @ApiOperation({ summary: 'Create a refund for the given vendor credit.' })
  @ApiResponse({ status: 201 })
  public async createRefundVendorCredit(
    @Param('vendorCreditId') vendorCreditId: string,
    @Body() refundVendorCreditDTO: RefundVendorCreditDto,
    @IdempotencyTransaction() trx?: Knex.Transaction,
  ): Promise<RefundVendorCredit> {
    return this.vendorCreditsRefundApplication.createRefundVendorCredit(
      Number(vendorCreditId),
      refundVendorCreditDTO,
      trx,
    );
  }

  /**
   * Deletes a refund vendor credit.
   * @param {number} refundCreditId
   * @returns {Promise<void>}
   */
  @Delete('refunds/:refundCreditId')
  @RequirePermission(VendorCreditAction.Refund, AbilitySubject.VendorCredit)
  @ApiOperation({ summary: 'Delete a refund for the given vendor credit.' })
  public async deleteRefundVendorCredit(
    @Param('refundCreditId') refundCreditId: string,
  ): Promise<void> {
    return this.vendorCreditsRefundApplication.deleteRefundVendorCredit(
      Number(refundCreditId),
    );
  }
}
