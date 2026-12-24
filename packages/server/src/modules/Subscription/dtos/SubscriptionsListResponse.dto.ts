import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SubscriptionResponseDto } from './SubscriptionResponse.dto';

export class FreeTransactionsDto {
  @ApiProperty({ example: 12, description: 'Distinct free transactions used.' })
  used: number;

  @ApiProperty({
    example: 15,
    description:
      'Maximum number of free transactions an organization can keep at a time.',
  })
  limit: number;
}

export class SubscriptionsListResponseDto {
  @ApiProperty({ type: [SubscriptionResponseDto] })
  subscriptions: SubscriptionResponseDto[];

  @ApiPropertyOptional({ type: FreeTransactionsDto })
  freeTransactions?: FreeTransactionsDto;
}
