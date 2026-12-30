import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  ValidateNested,
} from 'class-validator';
import { CategorizeBankTransactionDto } from './CategorizeBankTransaction.dto';

export class BankUpdateValueDto {
  @ApiProperty()
  version: string;

  @ApiProperty({ description: 'Signed bank amount, negative for withdrawals.' })
  amount: number;

  @ApiProperty({ format: 'date' })
  date: string;

  @ApiProperty({ type: String, nullable: true })
  currencyCode: string | null;

  @ApiProperty()
  removed: boolean;

  @ApiProperty({
    description: 'The user kept the original posting for this revision.',
  })
  resolved: boolean;
}

export class BankUpdateRowDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ type: String, nullable: true })
  description: string | null;

  @ApiProperty({ format: 'date' })
  date: string;

  @ApiProperty()
  amount: number;

  @ApiProperty({ type: String, nullable: true })
  currencyCode: string | null;

  @ApiProperty({ type: BankUpdateValueDto, nullable: true })
  update: BankUpdateValueDto | null;
}

export class BankUpdatePostingDto extends CategorizeBankTransactionDto {
  @ApiProperty({ type: String, nullable: true })
  creditAccountName: string | null;
}

export class BankUpdateReviewDto {
  @ApiProperty()
  postingId: number;

  @ApiProperty()
  accountId: number;

  @ApiProperty({ type: String, nullable: true })
  accountName: string | null;

  @ApiProperty({ type: Number, nullable: true })
  reconciliationId: number | null;

  @ApiProperty({ type: Number, nullable: true })
  reconciliationAccountId: number | null;

  @ApiProperty({ type: String, nullable: true })
  reconciliationAccountName: string | null;

  @ApiProperty()
  isLocked: boolean;

  @ApiProperty()
  canRecategorize: boolean;

  @ApiProperty({ type: BankUpdatePostingDto })
  posting: BankUpdatePostingDto;

  @ApiProperty({ type: [BankUpdateRowDto] })
  rows: BankUpdateRowDto[];
}

export class ResolveBankUpdateDto {
  @ApiProperty()
  @IsInt()
  @IsPositive()
  postingId: number;

  @ApiProperty({
    type: [String],
    description: 'Unresolved revisions in feed row order.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  versions: string[];

  @ApiProperty({ enum: ['keep', 'apply'] })
  @IsIn(['keep', 'apply'])
  action: 'keep' | 'apply';

  @ApiPropertyOptional({ type: CategorizeBankTransactionDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CategorizeBankTransactionDto)
  posting?: CategorizeBankTransactionDto;
}
