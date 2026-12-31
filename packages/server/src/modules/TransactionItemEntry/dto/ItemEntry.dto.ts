import { ToNumber } from '@/common/decorators/Validators';
import { DiscountType } from '@/common/types/Discount';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ItemLinkDto } from '@/modules/Items/dtos/ItemLink.dto';

export class ItemEntryBatchDto {
  @IsNotEmpty()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description: 'The id of the batch',
    example: 1,
  })
  batchId: number;

  @IsNotEmpty()
  @ToNumber()
  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'The quantity allocated from the batch',
    example: 5,
  })
  quantity: number;
}

export class ItemEntryDto {
  @IsInt()
  @IsOptional()
  @ApiProperty({
    description: 'The index of the item entry',
    example: 1,
  })
  index: number;

  @ToNumber()
  @IsOptional()
  @IsInt()
  @ApiProperty({
    description: 'The id of the item',
    example: 1,
    required: false,
  })
  itemId?: number;

  @ApiProperty({
    description: 'The nested item summary',
    type: ItemLinkDto,
    required: false,
  })
  item?: ItemLinkDto;

  @IsNotEmpty()
  @ToNumber()
  @IsNumber()
  @ApiProperty({
    description: 'The rate of the item entry',
    example: 1,
  })
  rate: number;

  @IsNotEmpty()
  @ToNumber()
  @IsNumber()
  @ApiProperty({
    description: 'The quantity of the item entry',
    example: 1,
  })
  quantity: number;

  @IsOptional()
  @IsNotEmpty()
  @IsNumber()
  @ToNumber()
  @ApiProperty({
    description: 'The discount of the item entry',
    example: 1,
  })
  discount?: number;

  @IsOptional()
  @IsEnum(DiscountType)
  @ApiProperty({
    description: 'The type of the discount',
    example: DiscountType.Percentage,
  })
  discountType?: DiscountType = DiscountType.Percentage;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'The description of the item entry',
    example: 'This is a description',
    required: false,
  })
  description?: string;

  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @ApiProperty({
    description: 'The tax code of the item entry',
    example: '123456',
  })
  taxCode?: string;

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The tax rate id of the item entry',
    example: 1,
  })
  taxRateId?: number;

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The warehouse id of the item entry',
    example: 1,
  })
  warehouseId?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description: 'The batch id of the item entry',
    example: 1,
    required: false,
  })
  batchId?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemEntryBatchDto)
  @ApiProperty({
    description: 'The batch allocations of the item entry',
    type: [ItemEntryBatchDto],
    required: false,
  })
  batches?: ItemEntryBatchDto[];

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The project id of the item entry',
    example: 1,
  })
  projectId?: number;

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The project ref id of the item entry',
    example: 1,
  })
  projectRefId?: number;

  @IsOptional()
  @IsNotEmpty()
  @IsString()
  @IsIn(['TASK', 'BILL', 'EXPENSE'])
  @ApiProperty({
    description: 'The project ref type of the item entry',
    example: 'TASK',
  })
  projectRefType?: string;

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsNumber()
  @ApiProperty({
    description: 'The project ref invoiced amount of the item entry',
    example: 100,
  })
  projectRefInvoicedAmount?: number;

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The sell account id of the item entry',
    example: 1020,
    required: false,
  })
  sellAccountId?: number;

  @IsOptional()
  @ToNumber()
  @IsNotEmpty()
  @IsInt()
  @ApiProperty({
    description: 'The cost account id of the item entry',
    example: 1021,
    required: false,
  })
  costAccountId?: number;

  // Formatted fields from transformer
  @ApiProperty({
    description: 'The computed amount of the item entry (quantity * rate)',
    example: 100,
    required: false,
  })
  amount?: number;

  @ApiProperty({
    description: 'Formatted quantity of the item entry',
    example: '12',
    required: false,
  })
  quantityFormatted?: string;

  @ApiProperty({
    description: 'Formatted rate of the item entry',
    example: '$10.00',
    required: false,
  })
  rateFormatted?: string;

  @ApiProperty({
    description: 'Formatted discount amount of the item entry',
    example: '$2.00',
    required: false,
  })
  discountFormatted?: string;

  @ApiProperty({
    description:
      'Formatted total of the item entry after its discount, without tax on tax-exclusive entries',
    example: '$100.00',
    required: false,
  })
  totalFormatted?: string;
}
