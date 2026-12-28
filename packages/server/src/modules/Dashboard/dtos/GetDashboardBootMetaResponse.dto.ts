import { ApiExtraModels, ApiProperty } from '@nestjs/swagger';

class RoleAbilityResponseDto {
  @ApiProperty({
    description: 'The subject of the ability',
    example: 'all',
  })
  subject: string;

  @ApiProperty({
    description: 'The action permitted for the subject',
    example: 'manage',
  })
  action: string;
}

class DashboardFeatureResponseDto {
  @ApiProperty({
    description: 'The name of the feature',
    example: 'warehouses',
  })
  name: string;

  @ApiProperty({
    description: 'Whether the feature is accessible for the tenant',
    example: true,
  })
  isAccessible: boolean;

  @ApiProperty({
    description:
      'Whether the server requires an Enterprise license to configure this feature',
    example: false,
  })
  isLocked: boolean;

  @ApiProperty({
    description: 'The default accessibility of the feature',
    example: false,
  })
  defaultAccessible: boolean;
}

@ApiExtraModels(RoleAbilityResponseDto, DashboardFeatureResponseDto)
export class GetDashboardBootMetaResponseDto {
  @ApiProperty({
    description: 'List of abilities for the current user',
    type: [RoleAbilityResponseDto],
    example: [
      { subject: 'all', action: 'manage' },
      { subject: 'invoices', action: 'read' },
    ],
  })
  abilities: RoleAbilityResponseDto[];

  @ApiProperty({
    description: 'List of features and their accessibility',
    type: [DashboardFeatureResponseDto],
    example: [
      {
        name: 'warehouses',
        isAccessible: true,
        defaultAccessible: false,
        isLocked: false,
      },
      {
        name: 'budgeting',
        isAccessible: false,
        defaultAccessible: false,
        isLocked: true,
      },
    ],
  })
  features: DashboardFeatureResponseDto[];

  @ApiProperty({
    description: 'Whether the app is running on Bigcapital Cloud',
    example: true,
  })
  isBigcapitalCloud: boolean;

  @ApiProperty({
    description: 'Whether this installation accepts product feedback.',
    example: true,
  })
  feedbackEnabled: boolean;

  @ApiProperty({
    description:
      'Whether this installation accepts dashboard interaction events',
    example: false,
  })
  analyticsEnabled: boolean;

  @ApiProperty({
    description:
      'Whether this server has an active self-hosted Enterprise license',
    example: false,
  })
  enterpriseLicenseActive: boolean;
}
