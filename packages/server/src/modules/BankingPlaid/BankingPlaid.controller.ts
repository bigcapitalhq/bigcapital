import { Body, Controller, Post } from '@nestjs/common';
import { PlaidApplication } from './PlaidApplication';
import { PlaidItemDto } from './dtos/PlaidItem.dto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireSubscriptionFeature } from '@/modules/Subscription/decorators/RequireSubscriptionFeature.decorator';
import { SubscriptionFeature } from '@/modules/Subscription/SubscriptionFeatures';

@Controller('banking/plaid')
@ApiTags('Banking Plaid')
@RequireSubscriptionFeature(SubscriptionFeature.BankFeeds, {
  requirePaid: true,
})
export class BankingPlaidController {
  /**
   * Connects bank accounts through Plaid without affecting existing feed webhooks.
   */
  constructor(private readonly plaidApplication: PlaidApplication) {}

  /**
   * Starts Plaid Link for an eligible organization.
   */
  @Post('link-token')
  @ApiOperation({ summary: 'Get Plaid link token' })
  getLinkToken() {
    return this.plaidApplication.getLinkToken();
  }

  /**
   * Checks eligibility again before saving a new bank connection.
   */
  @Post('exchange-token')
  @ApiOperation({ summary: 'Exchange Plaid access token' })
  exchangeToken(@Body() itemDTO: PlaidItemDto) {
    return this.plaidApplication.exchangeToken(itemDTO);
  }
}
