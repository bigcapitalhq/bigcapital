import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, IsArray, IsInt, Min } from 'class-validator';

export class BulkDeleteBudgetsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Min(1, { each: true })
  @ApiProperty({
    description: 'IDs of the budgets to delete',
    type: 'array',
    items: { type: 'integer', minimum: 1 },
    minItems: 1,
    example: [1, 2, 3],
  })
  ids: number[];
}
