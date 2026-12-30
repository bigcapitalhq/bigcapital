import type { Ability } from '@casl/ability';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { Account } from '@/modules/Accounts/models/Account.model';
import { Branch } from '@/modules/Branches/models/Branch.model';
import { Warehouse } from '@/modules/Warehouses/models/Warehouse.model';
import { Item } from '@/modules/Items/models/Item';
import { Customer } from '@/modules/Customers/models/Customer';
import { Vendor } from '@/modules/Vendors/models/Vendor';
import type { Model } from 'objection';
import { ClsService } from 'nestjs-cls';
import { AbilitySubject } from '@/modules/Roles/Roles.types';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenantUser } from '@/modules/Tenancy/TenancyModels/models/TenantUser.model';
import { CustomReport } from './CustomReport.model';
import {
  CreateCustomReportDto,
  UpdateCustomReportDto,
} from './CustomReport.dto';
import { reportActions, validateConfiguration } from './configuration';

/** Limit saved reports to the statements available to the current role. */
export function accessibleTypes(ability: Ability) {
  return Object.keys(reportActions).filter(
    /** Reuse the permission required by the underlying report. */
    (type) => ability.can(reportActions[type], AbilitySubject.Report),
  );
}

@Injectable()
export class CustomReportsService {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly cls: ClsService,
    @Inject(CustomReport.name)
    private readonly reports: TenantModelProxy<typeof CustomReport>,
    @Inject(TenantUser.name)
    private readonly users: TenantModelProxy<typeof TenantUser>,
  ) {}

  /** Resolve ownership against the active tenant's user table. */
  private async userId() {
    const user = await this.users()
      .query()
      .findOne('systemUserId', this.cls.get('userId'))
      .throwIfNotFound();
    return user.id;
  }

  /** Enforce visibility and underlying report access on every query, including writes. */
  private visible(ability: Ability, userId: number, editing = false) {
    return this.reports()
      .query()
      .whereIn('reportType', accessibleTypes(ability))
      .where(
        /** Admins may manage shared reports but never another user's private reports. */
        (builder) => {
          builder.where('createdBy', userId);
          if (!editing || ability.can('manage', 'all'))
            builder.orWhere('visibility', 'organization');
        },
      );
  }

  /** Load names in one batch without exposing tenant user records. */
  async list(ability: Ability, id?: number) {
    const userId = await this.userId();
    const query = this.visible(ability, userId);
    if (id !== undefined) query.where('id', id);
    const rows = await query.orderBy('updatedAt', 'desc');
    const owners = await this.users()
      .query()
      .select('id', 'firstName', 'lastName')
      .findByIds(
        rows.map(
          /** Collect creator IDs for the visible rows. */
          (row) => row.createdBy,
        ),
      );
    const names = new Map(
      owners.map(
        /** Index names by tenant user ID. */
        (owner) => [owner.id, owner.fullName],
      ),
    );
    return rows.map(
      /** Return only display metadata and the permitted settings. */
      (row) => ({
        ...row,
        ownerName: names.get(row.createdBy) ?? '',
        isOwner: row.createdBy === userId,
        canEdit: row.createdBy === userId || ability.can('manage', 'all'),
      }),
    );
  }

  /** Hide the existence of inaccessible reports. */
  async get(ability: Ability, id: number) {
    const [report] = await this.list(ability, id);
    if (!report) throw new NotFoundException();
    return {
      ...report,
      hasMissingFilters: await this.hasMissingFilters(report.configuration),
    };
  }

  /** Preserve missing selections so a deleted record never silently broadens the saved filter. */
  private async hasMissingFilters(configuration: Record<string, unknown>) {
    const filters = {
      branchesIds: Branch,
      accountsIds: Account,
      accountId: Account,
      accountIds: Account,
      warehousesIds: Warehouse,
      itemsIds: Item,
      customersIds: Customer,
      vendorsIds: Vendor,
    };
    for (const [key, model] of Object.entries(filters)) {
      const value = configuration[key];
      if (value == null) continue;
      const ids = [
        ...new Set((Array.isArray(value) ? value : [value]).map(Number)),
      ];
      if (!ids.length) continue;
      const tenantModel = this.moduleRef.get<TenantModelProxy<typeof Model>>(
        model.name,
        { strict: false },
      );
      const records = await tenantModel().query().select('id').findByIds(ids);
      if (records.length !== ids.length) return true;
    }
    return false;
  }

  /** Create a report owned by the authenticated tenant user. */
  async create(ability: Ability, input: CreateCustomReportDto) {
    if (!accessibleTypes(ability).includes(input.reportType))
      throw new ForbiddenException();
    validateConfiguration(input.configuration);
    const row = await this.reports()
      .query()
      .insert({
        createdBy: await this.userId(),
        name: input.name.trim(),
        description: input.description,
        visibility: input.visibility,
        configuration: input.configuration,
        reportType: input.reportType,
      });
    return this.get(ability, row.id);
  }

  /** Update only mutable settings and keep ownership and report type immutable. */
  async update(ability: Ability, id: number, input: UpdateCustomReportDto) {
    if (input.configuration) validateConfiguration(input.configuration);
    const userId = await this.userId();
    const query = this.visible(ability, userId, true).where('id', id);
    if (input.visibility === 'private') query.where('createdBy', userId);
    const changed = await query.patch({
      name: input.name?.trim(),
      description: input.description,
      visibility: input.visibility,
      configuration: input.configuration,
    });
    if (!changed) throw new NotFoundException();
    return this.get(ability, id);
  }

  /** Delete only an editable report in the active organization. */
  async remove(ability: Ability, id: number) {
    const deleted = await this.visible(
      ability,
      await this.userId(),
      true,
    ).deleteById(id);
    if (!deleted) throw new NotFoundException();
  }
}
