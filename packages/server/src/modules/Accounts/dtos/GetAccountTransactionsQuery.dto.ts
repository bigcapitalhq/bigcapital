import { IsInt, IsOptional, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ToNumber } from '@/common/decorators/Validators';

export class GetAccountTransactionsQueryDto {
  @ApiPropertyOptional({
    type: Number,
    description: 'ID of the account to fetch transactions for',
  })
  @IsOptional()
  @IsInt()
  @ToNumber()
  accountId?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    default: 1,
    description: 'Page number, starting at 1',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @ToNumber()
  page?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    default: 50,
    description: 'Number of transactions per page',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @ToNumber()
  pageSize?: number;
}
