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
import { VendorCreditApplyBillsApplicationService } from './VendorCreditApplyBillsApplication.service';
import {
  ApiBody,
  ApiExtraModels,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { ApplyVendorCreditToBillsDto } from './dtos/ApplyVendorCreditToBills.dto';
import { VendorCreditAppliedBillResponseDto } from './dtos/VendorCreditAppliedBillResponse.dto';
import { VendorCreditBillToApplyResponseDto } from './dtos/VendorCreditBillToApplyResponse.dto';
import { RequirePermission } from '@/modules/Roles/RequirePermission.decorator';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { VendorCreditAction } from '../VendorCredit/types/VendorCredit.types';

@Controller('vendor-credits')
@ApiTags('Vendor Credits Apply Bills')
@ApiCommonHeaders()
@ApiExtraModels(
  VendorCreditAppliedBillResponseDto,
  VendorCreditBillToApplyResponseDto,
)
@UseGuards(AuthorizationGuard, PermissionGuard)
export class VendorCreditApplyBillsController {
  constructor(
    private readonly vendorCreditApplyBillsApplication: VendorCreditApplyBillsApplicationService,
  ) {}

  @Get(':vendorCreditId/bills-to-apply')
  @RequirePermission(VendorCreditAction.View, AbilitySubject.VendorCredit)
  @ApiOperation({
    summary: 'Get bills that can be applied with this vendor credit.',
  })
  @ApiResponse({
    status: 200,
    description: 'Bills that can be applied with this vendor credit.',
    schema: {
      type: 'array',
      items: { $ref: getSchemaPath(VendorCreditBillToApplyResponseDto) },
    },
  })
  async getVendorCreditToApplyBills(
    @Param('vendorCreditId') vendorCreditId: number,
  ) {
    return this.vendorCreditApplyBillsApplication.getVendorCreditToApplyBills(
      vendorCreditId,
    );
  }

  @Post(':vendorCreditId/apply-to-bills')
  @Idempotent()
  @RequirePermission(VendorCreditAction.Edit, AbilitySubject.VendorCredit)
  @ApiOperation({ summary: 'Apply vendor credit to the given bills.' })
  @ApiResponse({ status: 201 })
  @ApiBody({ type: ApplyVendorCreditToBillsDto })
  async applyVendorCreditToBills(
    @Param('vendorCreditId') vendorCreditId: number,
    @Body() applyCreditToBillsDTO: ApplyVendorCreditToBillsDto,
    @IdempotencyTransaction() trx?: Knex.Transaction,
  ) {
    return this.vendorCreditApplyBillsApplication.applyVendorCreditToBills(
      vendorCreditId,
      applyCreditToBillsDTO,
      trx,
    );
  }

  @Delete('applied-bills/:vendorCreditAppliedBillId')
  @RequirePermission(VendorCreditAction.Edit, AbilitySubject.VendorCredit)
  @ApiOperation({ summary: 'Remove an applied bill from the vendor credit.' })
  async deleteAppliedBillToVendorCredit(
    @Param('vendorCreditAppliedBillId') vendorCreditAppliedBillId: number,
  ) {
    return this.vendorCreditApplyBillsApplication.deleteAppliedBillToVendorCredit(
      vendorCreditAppliedBillId,
    );
  }

  @Get(':vendorCreditId/applied-bills')
  @RequirePermission(VendorCreditAction.View, AbilitySubject.VendorCredit)
  @ApiOperation({ summary: 'Get bills already applied to this vendor credit.' })
  @ApiResponse({
    status: 200,
    description:
      'The bills applied to the vendor credit have been successfully retrieved.',
    schema: {
      type: 'array',
      items: { $ref: getSchemaPath(VendorCreditAppliedBillResponseDto) },
    },
  })
  async getAppliedBillsToVendorCredit(
    @Param('vendorCreditId') vendorCreditId: number,
  ) {
    return this.vendorCreditApplyBillsApplication.getAppliedBillsToVendorCredit(
      vendorCreditId,
    );
  }
}
