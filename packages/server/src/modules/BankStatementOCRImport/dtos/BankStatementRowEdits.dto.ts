import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsObject,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
  ValidateBy,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

/** Omission leaves a field unchanged while explicit nulls still require validation. */
function provided(_: unknown, value: unknown): boolean {
  return value !== undefined;
}

/** An appended row needs both a transaction date and a signed amount. */
function requiredOnAppend(
  row: BankStatementRowEditDto,
  value: unknown,
): boolean {
  return row.id === undefined || value !== undefined;
}

/** Accepts only numeric values that fit the bank feed's DECIMAL(13,3) without rounding. */
function IsStatementMoney(): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isStatementMoney',
      validator: {
        /** Reject strings and sub-mill amounts, including exponential notation. */
        validate(value: unknown) {
          return (
            typeof value === 'number' &&
            /^-?\d{1,10}(?:\.\d{1,3})?$/.test(String(value))
          );
        },
      },
    },
    {
      message:
        '$property must be a number with up to 10 integer digits and 3 decimal places.',
    },
  );
}

export class BankStatementRowEditDto {
  @ApiPropertyOptional({ description: 'Omit the ID to append a missing row.' })
  @ValidateIf(provided)
  @IsInt()
  @Min(1)
  @Max(4294967295)
  id?: number;

  @ApiPropertyOptional({
    format: 'date',
    description: 'Required for a new row.',
  })
  @ValidateIf(requiredOnAppend)
  @IsDateString({ strict: true })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  date?: string;

  @ApiPropertyOptional({ maxLength: 16000 })
  @ValidateIf(provided)
  @IsString()
  @MaxLength(16000)
  description?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @ValidateIf(provided)
  @IsString()
  @MaxLength(255)
  referenceNo?: string;

  @ApiPropertyOptional({
    description: 'Signed nonzero transaction amount. Required for a new row.',
    multipleOf: 0.001,
  })
  @ValidateIf(requiredOnAppend)
  @IsStatementMoney()
  @NotEquals(0)
  amount?: number;

  @ApiPropertyOptional({ multipleOf: 0.001 })
  @ValidateIf(provided)
  @IsStatementMoney()
  balance?: number;

  @ApiPropertyOptional()
  @ValidateIf(provided)
  @IsBoolean()
  isExcluded?: boolean;
}

export class BankStatementRowEditsDto {
  static readonly forbidNonWhitelisted = true;
  static readonly redactValidationValues = true;

  @ApiProperty({ description: 'Revision shown when the draft was loaded.' })
  @IsInt()
  @Min(1)
  revision: number;

  @ApiProperty({ type: [BankStatementRowEditDto], minItems: 1, maxItems: 500 })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(
    /** Validate every row against the review fields allowed in a patch. */
    () => BankStatementRowEditDto,
  )
  rows: BankStatementRowEditDto[];
}
