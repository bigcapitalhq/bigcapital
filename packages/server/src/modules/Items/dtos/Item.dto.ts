import {
  IsString,
  IsIn,
  IsBoolean,
  IsNumber,
  IsInt,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  ValidateNested,
  ValidateIf,
  MaxLength,
  Min,
  IsNotEmpty,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ItemImageLinkDto } from './ItemImage.dto';
import { IsOptional, ToNumber } from '@/common/decorators/Validators';
import {
  ITEM_UNITS,
  ItemUnit,
  INVENTORY_TRACKING,
  MAX_ITEM_IMAGES,
  type InventoryTracking,
} from '../Items.constants';

export class CommandItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  @ApiProperty({
    description: 'Item name',
    example: 'Ergonomic Office Chair Model X-2000',
  })
  name: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(['service', 'non-inventory', 'inventory'])
  @ApiProperty({
    description: 'Item type',
    enum: ['service', 'non-inventory', 'inventory'],
    example: 'inventory',
  })
  type: 'service' | 'non-inventory' | 'inventory';

  @IsIn([...INVENTORY_TRACKING])
  @ValidateIf((_item, value) => value !== undefined)
  @ApiProperty({
    enum: [...INVENTORY_TRACKING],
    description: 'Inventory tracking mode. New items default to none.',
    required: false,
  })
  inventoryTracking?: InventoryTracking;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  @ApiProperty({
    description: 'Item code/SKU',
    required: false,
    example: 'CHAIR-X2000',
  })
  code?: string;

  @IsOptional()
  @ToNumber()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @ApiProperty({
    description:
      'Stock level at which the item should be reordered (inventory items only)',
    required: false,
    minimum: 0,
    example: 10,
  })
  reorderPoint?: number;

  @IsOptional()
  @IsString()
  @IsIn([...ITEM_UNITS])
  @MaxLength(20)
  @ApiProperty({
    description: 'Unit of measure the item is measured in',
    enum: [...ITEM_UNITS],
    example: 'kg',
    required: false,
  })
  unit?: ItemUnit;

  // Purchase attributes
  @IsOptional()
  @IsBoolean()
  @ApiProperty({
    description: 'Whether the item can be purchased',
    required: false,
    example: true,
  })
  purchasable?: boolean;

  @IsOptional()
  @ToNumber()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @ValidateIf((o) => o.purchasable === true)
  @ApiProperty({
    description: 'Cost price of the item',
    required: false,
    minimum: 0,
    example: 299.99,
  })
  costPrice?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @ValidateIf((o) => o.purchasable === true)
  @ApiProperty({
    description: 'ID of the cost account',
    required: false,
    minimum: 0,
    example: 1001,
  })
  costAccountId?: number;

  // Sell attributes
  @IsOptional()
  @IsBoolean()
  @ApiProperty({
    description: 'Whether the item can be sold',
    required: false,
    example: true,
  })
  sellable?: boolean;

  @IsOptional()
  @ToNumber()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @ValidateIf((o) => o.sellable === true)
  @ApiProperty({
    description: 'Selling price of the item',
    required: false,
    minimum: 0,
    example: 399.99,
  })
  sellPrice?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @ValidateIf((o) => o.sellable === true)
  @ApiProperty({
    description: 'ID of the sell account',
    required: false,
    minimum: 0,
    example: 2001,
  })
  sellAccountId?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @ValidateIf((o) => o.type === 'inventory')
  @ApiProperty({
    description: 'ID of the inventory account (required for inventory items)',
    required: false,
    minimum: 0,
    example: 3001,
  })
  inventoryAccountId?: number;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Description shown on sales documents',
    required: false,
    example:
      'Premium ergonomic office chair with adjustable height, lumbar support, and breathable mesh back',
  })
  sellDescription?: string;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Description shown on purchase documents',
    required: false,
    example: 'Ergonomic office chair - Model X-2000 with standard features',
  })
  purchaseDescription?: string;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description: 'ID of the tax rate applied to sales',
    required: false,
    example: 1,
  })
  sellTaxRateId?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @ApiProperty({
    description: 'ID of the tax rate applied to purchases',
    required: false,
    example: 1,
  })
  purchaseTaxRateId?: number;

  @IsOptional()
  @ToNumber()
  @IsInt()
  @Min(0)
  @ApiProperty({
    description: 'ID of the item category',
    required: false,
    minimum: 0,
    example: 5,
  })
  categoryId?: number;

  @IsOptional()
  @IsString()
  @ApiProperty({
    description: 'Additional notes about the item',
    required: false,
    example:
      'Available in black, gray, and navy colors. 5-year warranty included.',
  })
  note?: string;

  @IsOptional()
  @IsBoolean()
  @ApiProperty({
    description: 'Whether the item is active',
    required: false,
    default: true,
    example: true,
  })
  active?: boolean;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  @ApiProperty({
    description: 'IDs of media files associated with the item',
    required: false,
    type: [Number],
    example: [1, 2, 3],
  })
  mediaIds?: number[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ITEM_IMAGES)
  @ValidateNested({ each: true })
  @Type(
    /** Transform each selected picture into a validated image link. */
    () => ItemImageLinkDto,
  )
  @ApiProperty({
    description: 'Unlinked pictures to add when saving this item',
    required: false,
    type: [ItemImageLinkDto],
    maxItems: MAX_ITEM_IMAGES,
  })
  imageLinks?: ItemImageLinkDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ITEM_IMAGES)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ApiProperty({
    description: 'Pictures to return from this item to the image library',
    required: false,
    type: [Number],
    maxItems: MAX_ITEM_IMAGES,
  })
  removedImageIds?: number[];

  @ValidateIf(
    /** Omitted order preserves existing positions, while an empty array means no images. */
    (_item, value) => value !== undefined,
  )
  @IsArray()
  @ArrayMaxSize(MAX_ITEM_IMAGES)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ApiProperty({
    description:
      'All image IDs after additions and removals, cover image first',
    required: false,
    type: 'array',
    items: { type: 'integer', minimum: 1 },
    maxItems: MAX_ITEM_IMAGES,
    uniqueItems: true,
  })
  imageOrder?: number[];
}

export class CreateItemDto extends CommandItemDto {}
export class EditItemDto extends CommandItemDto {}
