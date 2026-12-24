import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NumberFormatQueryDto } from '@/modules/BankingTransactions/dtos/NumberFormatQuery.dto';
import {
  FinancialTableColumnDto,
  FinancialReportTotalDto,
  FinancialReportMetaDto,
  FinancialTableDataDto,
} from '../../dtos/FinancialReportResponse.dto';
import {
  AGING_SUMMARY_COLUMN_KEYS,
  AgingSummaryColumnKey,
} from '../../common/constants/tableColumnKeys';

export class ARAgingPeriodDto {
  @ApiProperty({ description: 'Latest due date in the period, inclusive' })
  fromPeriod: string;

  @ApiPropertyOptional({
    description: 'Earliest due date in the period, inclusive',
  })
  toPeriod: string | null;

  @ApiProperty({
    description: 'Fewest days overdue in the period, inclusive',
    type: Number,
  })
  beforeDays: number;

  @ApiPropertyOptional({
    description: 'Most days overdue in the period, inclusive',
    type: Number,
  })
  toDays: number | null;
}

export class ARAgingPeriodTotalDto extends ARAgingPeriodDto {
  @ApiProperty({ description: 'Period total', type: FinancialReportTotalDto })
  total: FinancialReportTotalDto;
}

export class ARAgingCustomerDto {
  @ApiProperty({ description: 'Customer name' })
  customerName: string;

  @ApiProperty({
    description: 'Current balance',
    type: FinancialReportTotalDto,
  })
  current: FinancialReportTotalDto;

  @ApiProperty({ description: 'Aging periods', type: [ARAgingPeriodTotalDto] })
  aging: ARAgingPeriodTotalDto[];

  @ApiProperty({ description: 'Customer total', type: FinancialReportTotalDto })
  total: FinancialReportTotalDto;
}

export class ARAgingSummaryDataDto {
  @ApiProperty({
    description: 'Customers aging data',
    type: [ARAgingCustomerDto],
  })
  customers: ARAgingCustomerDto[];

  @ApiProperty({ description: 'Current total', type: FinancialReportTotalDto })
  current: FinancialReportTotalDto;

  @ApiProperty({ description: 'Aging totals', type: [ARAgingPeriodTotalDto] })
  aging: ARAgingPeriodTotalDto[];

  @ApiProperty({ description: 'Grand total', type: FinancialReportTotalDto })
  total: FinancialReportTotalDto;
}

export class ARAgingSummaryMetaDto extends FinancialReportMetaDto {
  @ApiProperty({ description: 'Formatted as-of date' })
  formattedAsDate: string;
}

export class ARAgingSummaryQueryResponseDto {
  @ApiProperty({ description: 'As-of date' })
  asDate: string;

  @ApiProperty({ description: 'Aging days before', type: Number })
  agingDaysBefore: number;

  @ApiProperty({ description: 'Number of aging periods', type: Number })
  agingPeriods: number;

  @ApiProperty({
    description: 'Number format settings',
    type: NumberFormatQueryDto,
  })
  numberFormat: NumberFormatQueryDto;

  @ApiProperty({ description: 'Customer IDs to include', type: [Number] })
  customersIds: number[];

  @ApiProperty({ description: 'Branch IDs to include', type: [Number] })
  branchesIds: number[];

  @ApiProperty({ description: 'Exclude zero balance accounts' })
  noneZero: boolean;
}

export class ARAgingSummaryResponseDto {
  @ApiProperty({
    description: 'Query parameters used to generate the report',
    type: ARAgingSummaryQueryResponseDto,
  })
  query: ARAgingSummaryQueryResponseDto;

  @ApiProperty({
    description: 'Aging columns definitions',
    type: [ARAgingPeriodDto],
  })
  columns: ARAgingPeriodDto[];

  @ApiProperty({
    description: 'Aging summary data',
    type: ARAgingSummaryDataDto,
  })
  data: ARAgingSummaryDataDto;

  @ApiProperty({ description: 'Report metadata', type: ARAgingSummaryMetaDto })
  meta: ARAgingSummaryMetaDto;
}

// Re-export table DTOs for convenience
export {
  FinancialTableCellDto as ARAgingSummaryTableCellDto,
  FinancialTableRowDto as ARAgingSummaryTableRowDto,
} from '../../dtos/FinancialReportResponse.dto';

export class ARAgingSummaryTableColumnDto extends FinancialTableColumnDto {
  @ApiProperty({
    description: 'Column key',
    enum: Object.values(AGING_SUMMARY_COLUMN_KEYS),
  })
  key: AgingSummaryColumnKey;
}

export class ARAgingSummaryTableDataDto extends FinancialTableDataDto {
  @ApiProperty({
    description: 'Table column definitions',
    type: [ARAgingSummaryTableColumnDto],
  })
  columns: ARAgingSummaryTableColumnDto[];
}

export class ARAgingSummaryTableResponseDto {
  @ApiProperty({
    description: 'Table data structure',
    type: () => ARAgingSummaryTableDataDto,
  })
  table: ARAgingSummaryTableDataDto;

  @ApiProperty({
    description: 'Query parameters used to generate the report',
    type: ARAgingSummaryQueryResponseDto,
  })
  query: ARAgingSummaryQueryResponseDto;

  @ApiProperty({ description: 'Report metadata', type: ARAgingSummaryMetaDto })
  meta: ARAgingSummaryMetaDto;
}
