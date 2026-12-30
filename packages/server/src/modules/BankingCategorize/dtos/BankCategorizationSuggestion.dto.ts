import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsPositive } from 'class-validator';

export class BankCategorizationSuggestionRequestDto {
  @ApiProperty({ description: 'One bank feed row to review.' })
  @IsInt()
  @IsPositive()
  uncategorizedTransactionId: number;
}

export class BankCategorizationSuggestionResponseDto {
  @ApiProperty({
    enum: ['suggested', 'review_match', 'unavailable', 'dismissed'],
  })
  status: 'suggested' | 'review_match' | 'unavailable' | 'dismissed';

  @ApiPropertyOptional()
  suggestionId?: number;

  @ApiPropertyOptional({ enum: ['history', 'ai'] })
  source?: 'history' | 'ai';

  @ApiPropertyOptional({ enum: ['other_expense', 'other_income'] })
  transactionType?: 'other_expense' | 'other_income';

  @ApiPropertyOptional()
  creditAccountId?: number;

  @ApiPropertyOptional({
    description: 'Number of consistent prior bookings for this merchant.',
  })
  historyCount?: number;
}
