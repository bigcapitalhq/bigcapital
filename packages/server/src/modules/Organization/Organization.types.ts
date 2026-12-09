import { TenantJobPayload } from '@/interfaces/Tenant';
import { SystemUser } from '../System/models/SystemUser';
import { TenantModel } from '../System/models/TenantModel';
import { BuildOrganizationDto } from './dtos/Organization.dto';

export interface IOrganizationSetupDTO {
  organizationName: string;
  baseCurrency: string;
  fiscalYear: string;
  industry: string;
  timeZone: string;
}

export interface IOrganizationBuildDTO {
  name: string;
  industry: string;
  location: string;
  baseCurrency: string;
  timezone: string;
  fiscalYear: string;
  dateFormat?: string;
}

interface OrganizationAddressDTO {
  address1: string;
  address2: string;
  postalCode: string;
  city: string;
  stateProvince: string;
  phone: string;
}

export interface IOrganizationUpdateDTO {
  name: string;
  location?: string;
  baseCurrency?: string;
  timezone?: string;
  fiscalYear?: string;
  industry?: string;
  taxNumber?: string;
  primaryColor?: string;
  logoKey?: string;
  address?: OrganizationAddressDTO;
}

export interface IOrganizationBuildEventPayload {
  tenantId: number;
  buildDTO: IOrganizationBuildDTO;
  systemUser: SystemUser;
}

export interface IOrganizationSetupStartedEventPayload {
  tenant: TenantModel;
  systemUser: SystemUser;
  buildDTO: BuildOrganizationDto;
}

export interface IOrganizationBuiltEventPayload {
  tenantId: number;
  tenant: TenantModel;
  systemUser: SystemUser;
}

export interface IOrganizationSetupFailedEventPayload {
  tenantId: number;
  organizationId: string;
  userId: number;
  errorName: string;
}

export const OrganizationBuildQueue = 'OrganizationBuildQueue';
export const OrganizationBuildQueueJob = 'OrganizationBuildQueueJob';

export interface OrganizationBuildQueueJobPayload extends TenantJobPayload {
  tenantId: number;
  buildDto: BuildOrganizationDto;
}

export interface BuildOrganizationResult {
  delay: number;
  processedOn: number;
  jobId: string;
}
