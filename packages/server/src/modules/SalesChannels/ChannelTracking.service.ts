import type { Ability } from '@casl/ability';
import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { ClsService } from 'nestjs-cls';
import { ItemAction } from '@/interfaces/Item';
import { CustomerAction } from '../Customers/types/Customers.types';
import { AbilitySubject } from '../Roles/Roles.types';
import { getAbilityForRole } from '../Roles/TenantAbilities';
import { PreferencesAction } from '../Settings/Settings.types';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { TenantUser } from '../Tenancy/TenancyModels/models/TenantUser.model';

@Injectable()
export class ChannelTrackingService {
  /**
   * Bind native creation commands to the user who enabled the relevant preference.
   */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly cls: ClsService,

    @Inject(TenantUser.name)
    private readonly tenantUserModel: TenantModelProxy<typeof TenantUser>,
  ) {}

  /**
   * Recheck the original user's access for both manual and background order imports.
   */
  async run(
    trx: Knex.Transaction,
    actor: number | null,
    subject: AbilitySubject.Item | AbilitySubject.Customer,
    save: (baseCurrency: string) => Promise<void>,
  ) {
    const action =
      subject === AbilitySubject.Item
        ? ItemAction.CREATE
        : CustomerAction.Create;
    await this.runAs(
      actor,
      /**
       * Authorize the selected type of tracking independently.
       */
      (ability) => ability.can(action, subject),
      /**
       * Resolve the currency inside the authorized import context.
       */
      async () => {
        const { baseCurrency } = await this.tenancy.getTenantMetadata();
        await save(baseCurrency);
      },
      trx,
    );
  }

  /**
   * Run an automated command only while its authorizing user still has access.
   */
  async runAs<T>(
    actor: number | null,
    allowed: (ability: Ability) => boolean,
    execute: (ability: Ability) => Promise<T>,
    trx?: Knex.Transaction,
  ) {
    if (!actor) return;
    const user = await this.tenantUserModel()
      .query(trx)
      .findOne({ systemUserId: actor, active: true })
      .withGraphFetched('role.permissions');
    if (!user?.role) return;
    const ability = getAbilityForRole(user.role);
    if (
      !ability.can(PreferencesAction.Mutate, AbilitySubject.Preferences) ||
      !allowed(ability)
    )
      return;

    return this.cls.run(
      /**
       * Attribute native creation events to the user who authorized the import, including in worker jobs.
       */
      async () => {
        this.cls.set('userId', actor);
        if (!(await this.tenancy.getSystemUser())?.active) return;
        // Native creation subscribers use tenant-bound models for auditing and webhooks.
        await this.cls.resolveProxyProviders();
        return execute(ability);
      },
    );
  }
}
