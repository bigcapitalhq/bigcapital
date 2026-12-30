import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { CashflowAction } from '@/modules/BankingTransactions/types/BankingTransactions.types';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import {
  RequirePermission,
  RequirePermissions,
} from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import { ResolveBankUpdateService } from './commands/ResolveBankUpdate.service';
import { ReviewBankUpdateService } from './queries/ReviewBankUpdate.service';
import {
  BankUpdateReviewDto,
  ResolveBankUpdateDto,
} from './dtos/BankUpdate.dto';

@Controller('banking/categorize/:uncategorizedTransactionId/bank-update')
@ApiTags('Banking Categorization')
@ApiCommonHeaders()
@ApiParam({
  name: 'uncategorizedTransactionId',
  type: Number,
  description: 'ID of any bank feed row linked to the categorized posting.',
})
@UseGuards(AuthorizationGuard, PermissionGuard)
export class BankUpdateController {
  /** Connects the bank feed review to the posting commands. */
  constructor(
    private readonly reviews: ReviewBankUpdateService,
    private readonly resolutions: ResolveBankUpdateService,
  ) {}

  /** Shows all source rows, including unchanged rows in the same posting. */
  @Get()
  @RequirePermission(CashflowAction.View, AbilitySubject.Cashflow)
  @ApiOperation({
    summary: 'Review bank changes to a categorized transaction.',
  })
  @ApiResponse({ status: 200, type: BankUpdateReviewDto })
  review(
    @Param('uncategorizedTransactionId', ParseIntPipe)
    uncategorizedTransactionId: number,
  ) {
    return this.reviews.review(uncategorizedTransactionId);
  }

  /** Resolves exactly the bank revisions the user reviewed. */
  @Post()
  @HttpCode(200)
  @RequirePermissions(
    { ability: CashflowAction.View, subject: AbilitySubject.Cashflow },
    { ability: CashflowAction.Create, subject: AbilitySubject.Cashflow },
    { ability: CashflowAction.Delete, subject: AbilitySubject.Cashflow },
  )
  @ApiOperation({
    summary: 'Keep the original posting or apply the reviewed corrections.',
  })
  @ApiResponse({ status: 200, description: 'The bank changes were resolved.' })
  @ApiResponse({
    status: 409,
    description: 'The posting or bank update changed during review.',
  })
  resolve(
    @Param('uncategorizedTransactionId', ParseIntPipe)
    uncategorizedTransactionId: number,
    @Body() body: ResolveBankUpdateDto,
  ) {
    return this.resolutions.resolve(uncategorizedTransactionId, body);
  }
}
