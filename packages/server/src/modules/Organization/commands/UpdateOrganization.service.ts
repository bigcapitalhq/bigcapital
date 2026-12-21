import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { UpdateOrganizationDto } from '../dtos/Organization.dto';
import { throwIfTenantNotExists } from '../Organization/_utils';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { events } from '@/common/events/events';
import { CommandOrganizationValidators } from './CommandOrganizationValidators.service';
import { TenantRepository } from '@/modules/System/repositories/Tenant.repository';
import { Injectable } from '@nestjs/common';
import { isEmpty, isEqual, omitBy, snakeCase } from 'lodash';
import type { PreferenceChange } from '@/modules/Settings/Settings.types';

const organizationPreferences = [
  'name',
  'industry',
  'location',
  'baseCurrency',
  'timezone',
  'fiscalYear',
  'language',
  'dateFormat',
  'taxNumber',
  'address',
  'primaryColor',
  'logoKey',
] as const satisfies readonly (keyof UpdateOrganizationDto)[];

/** Compare submitted General and Branding fields without exposing organization details. */
function getOrganizationChanges(
  previous: UpdateOrganizationDto,
  update: UpdateOrganizationDto,
): PreferenceChange[] {
  const changes: PreferenceChange[] = [];
  for (const key of organizationPreferences) {
    if (update[key] === undefined) continue;
    const unchanged =
      key === 'address'
        ? isEqual(
            omitBy(previous?.address, isEmpty),
            omitBy(update.address, isEmpty),
          )
        : (previous?.[key] ?? '') === (update[key] ?? '');
    if (!unchanged) {
      const group =
        key === 'primaryColor' || key === 'logoKey'
          ? 'branding'
          : 'organization';
      changes.push({ group, key: snakeCase(key) });
    }
  }
  return changes;
}

@Injectable()
export class UpdateOrganizationService {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly eventEmitter: EventEmitter2,
    private readonly commandOrganizationValidators: CommandOrganizationValidators,
    private readonly tenantRepository: TenantRepository,
  ) {}

  /**
   * Updates organization information.
   * @param {UpdateOrganizationDto} organizationDTO
   */
  public async execute(organizationDTO: UpdateOrganizationDto): Promise<void> {
    const tenant = await this.tenancyContext.getTenant(true);

    // Throw error if the tenant not exists.
    throwIfTenantNotExists(tenant);

    // Validate organization transactions before mutate base currency.
    if (organizationDTO.baseCurrency) {
      await this.commandOrganizationValidators.validateMutateBaseCurrency(
        tenant,
        organizationDTO.baseCurrency,
        tenant.metadata?.baseCurrency,
      );
    }
    await this.tenantRepository.saveMetadata(tenant.id, organizationDTO);

    if (organizationDTO.baseCurrency !== tenant.metadata?.baseCurrency) {
      // Triggers `onOrganizationBaseCurrencyUpdated` event.
      await this.eventEmitter.emitAsync(
        events.organization.baseCurrencyUpdated,
        {
          organizationDTO,
        },
      );
    }
    await this.eventEmitter.emitAsync(events.organization.metadataUpdated, {
      changes: getOrganizationChanges(tenant.metadata, organizationDTO),
    });
  }
}
