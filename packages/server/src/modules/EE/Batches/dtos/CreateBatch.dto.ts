import { ToNumber } from '@/common/decorators/Validators';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateBatchDto {
  static readonly forbidNonWhitelisted = true;

  @ApiProperty({
    description: 'The id of the inventory item',
    example: 1,
  })
  @ToNumber()
  @IsInt()
  @IsNotEmpty()
  itemId: number;

  @ApiProperty({
    description:
      'Warehouse for manual opening stock (defaults to the primary warehouse)',
    required: false,
  })
  @ToNumber()
  @IsInt()
  @Min(1)
  @IsOptional()
  openingWarehouseId?: number;

  @ApiProperty({
    description: 'The batch number',
    example: 'BATCH-001',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(191)
  batchNumber: string;

  @ApiProperty({
    description: 'The manufacturer batch reference',
    example: 'MFG-2026-01',
    required: false,
    nullable: true,
  })
  @IsString()
  @IsOptional()
  @MaxLength(191)
  batchRef?: string | null;

  @ApiProperty({
    description: 'The manufacturing date',
    example: '2026-01-01',
    type: String,
    format: 'date',
    required: false,
    nullable: true,
  })
  @IsDateString()
  @IsOptional()
  manufacturedDate?: Date | string | null;

  @ApiProperty({
    description: 'The expiry date',
    example: '2027-01-01',
    type: String,
    format: 'date',
    required: false,
    nullable: true,
  })
  @IsDateString()
  @IsOptional()
  expiryDate?: Date | string | null;

  @ApiProperty({
    description:
      'Manual opening stock. Omit when a receipt supplies the stock.',
    example: 100,
    type: Number,
    nullable: true,
    required: false,
  })
  @ToNumber()
  @IsNumber()
  @Min(0)
  @IsOptional()
  quantity?: number | null;
}
