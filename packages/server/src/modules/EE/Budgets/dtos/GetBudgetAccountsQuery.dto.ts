import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Min } from 'class-validator';
import { ToNumber } from '@/common/decorators/Validators';

export class GetBudgetAccountsQueryDto {
  @ApiPropertyOptional({
    description:
      'Budget ID used to retain inactive accounts with saved entries.',
  })
  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(1)
  budgetId?: number;
}
