import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiCommonHeaders } from '@/common/decorators/ApiCommonHeaders';
import { Features } from '@/common/types/Features';
import { FeatureGuard } from '@/modules/EE/FeatureGuard';
import { CashflowAction } from '@/modules/BankingTransactions/types/BankingTransactions.types';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { RequirePermissions } from '@/modules/Roles/RequirePermission.decorator';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import {
  BankCategorizationSuggestionRequestDto,
  BankCategorizationSuggestionResponseDto,
} from './dtos/BankCategorizationSuggestion.dto';
import { BankCategorizationSuggestions } from './suggestions/BankCategorizationSuggestions.service';

@Controller('banking/categorization-suggestions')
@ApiTags('Banking Categorization')
@ApiCommonHeaders()
@UseGuards(
  AuthorizationGuard,
  PermissionGuard,
  FeatureGuard(Features.BankCategorizationSuggestions),
)
@RequirePermissions(
  { ability: CashflowAction.View, subject: AbilitySubject.Cashflow },
  { ability: CashflowAction.Create, subject: AbilitySubject.Cashflow },
)
export class BankCategorizationSuggestionsController {
  /** Connects on-demand review actions to the tenant's suggestions. */
  constructor(private readonly suggestions: BankCategorizationSuggestions) {}

  /** Suggests an account without creating a cashflow. */
  @Post()
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Suggest a category for one bank transaction.' })
  @ApiResponse({ status: 200, type: BankCategorizationSuggestionResponseDto })
  @ApiResponse({
    status: 503,
    description: 'The suggestion provider is temporarily unavailable.',
  })
  suggest(@Body() body: BankCategorizationSuggestionRequestDto) {
    return this.suggestions.suggest(body.uncategorizedTransactionId);
  }

  /** Suppresses a proposal without excluding its bank transaction. */
  @Post(':id/dismiss')
  @HttpCode(204)
  @ApiOperation({ summary: 'Dismiss a bank transaction suggestion.' })
  @ApiResponse({ status: 204, description: 'Suggestion dismissed.' })
  dismiss(@Param('id', ParseIntPipe) id: number) {
    return this.suggestions.dismiss(id);
  }
}
