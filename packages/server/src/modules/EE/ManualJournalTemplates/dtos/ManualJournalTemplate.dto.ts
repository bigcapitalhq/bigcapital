import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsISO4217CurrencyCode,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { AccountingBasis } from '@/common/types/AccountingBasis';

export enum JournalTemplateSide {
  Debit = 'debit',
  Credit = 'credit',
}

export class ManualJournalTemplateEntryDto {
  @ApiProperty()
  @IsInt()
  @IsPositive()
  accountId: number;

  @ApiProperty({ enum: JournalTemplateSide })
  @IsEnum(JournalTemplateSide)
  side: JournalTemplateSide;

  @ApiPropertyOptional({
    description: 'Amount for the selected debit or credit side.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @IsPositive()
  @Max(9999999999.999)
  amount?: number;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @IsPositive()
  taxRateId?: number;
}

export class ManualJournalTemplateDto {
  @ApiProperty({ maxLength: 255 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiProperty({ maxLength: 255 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  description: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reference?: string | null;

  @ApiPropertyOptional({
    enum: AccountingBasis,
    nullable: true,
    description: 'Null includes the journal in both accrual and cash reports.',
  })
  @IsOptional()
  @IsEnum(AccountingBasis)
  basis?: AccountingBasis | null;

  @ApiPropertyOptional({
    description: 'Defaults to the organization base currency.',
  })
  @IsOptional()
  @IsISO4217CurrencyCode()
  currencyCode?: string;

  @ApiProperty({
    description: 'Whether the template fills in journal amounts.',
  })
  @IsBoolean()
  enterAmount: boolean;

  @ApiProperty({ type: [ManualJournalTemplateEntryDto], minItems: 2 })
  @IsArray()
  @ArrayMinSize(2)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ManualJournalTemplateEntryDto)
  entries: ManualJournalTemplateEntryDto[];
}

export class ManualJournalTemplateResponseDto extends ManualJournalTemplateDto {
  @ApiProperty()
  id: number;

  @ApiProperty({ required: true })
  currencyCode: string;
}

export class ManualJournalTemplateSummaryDto extends PickType(
  ManualJournalTemplateResponseDto,
  ['id', 'name', 'currencyCode', 'basis', 'enterAmount'] as const,
) {}

export class BulkDeleteManualJournalTemplatesDto {
  @ApiProperty({
    description: 'IDs of the journal templates to delete',
    type: 'array',
    items: { type: 'integer', minimum: 1 },
    minItems: 1,
    example: [1, 2, 3],
  })
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @IsPositive({ each: true })
  ids: number[];
}
