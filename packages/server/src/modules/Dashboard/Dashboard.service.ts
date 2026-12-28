import { ConfigService } from '@nestjs/config';
import { Inject } from '@nestjs/common';
import { TenantModelProxy } from '../System/models/TenantBaseModel';
import { FeaturesManager } from '../Features/FeaturesManager';
import { FeedbackService } from '../Feedback/Feedback.service';
import { isCloudDeployment } from '@/utils/deployment';
import { TenancyContext } from '../Tenancy/TenancyContext.service';
import { IFeatureAllItem } from '@/common/types/Features';
import { TenantUser } from '../Tenancy/TenancyModels/models/TenantUser.model';

interface IRoleAbility {
  subject: string;
  action: string;
}

interface IDashboardBootMeta {
  abilities: IRoleAbility[];
  features: IFeatureAllItem[];
  isBigcapitalCloud: boolean;
  feedbackEnabled: boolean;
  analyticsEnabled: boolean;
  enterpriseLicenseActive: boolean;
}

export class DashboardService {
  /**
   * Resolve workspace permissions, licensed features, feedback and analytics availability.
   */
  constructor(
    private readonly config: ConfigService,
    private readonly featuresManager: FeaturesManager,
    private readonly feedback: FeedbackService,
    private readonly tenancyContext: TenancyContext,

    @Inject(TenantUser.name)
    private readonly tenantUserModel: TenantModelProxy<typeof TenantUser>,
  ) {}

  /**
   * Retrieve dashboard meta.
   */
  public getBootMeta = async (): Promise<IDashboardBootMeta> => {
    // Retrieves all orgnaization abilities.
    const abilities = await this.getBootAbilities();

    // Retrieves all organization features.
    const { features, enterpriseLicenseActive } =
      await this.featuresManager.getSnapshot();

    return {
      abilities,
      features,
      enterpriseLicenseActive,
      isBigcapitalCloud: isCloudDeployment(),
      feedbackEnabled: this.feedback.isEnabled(),
      // Provide a boolean tracking preference without exposing the server's PostHog key.
      analyticsEnabled: !!this.config.get<string>('posthog.apiKey')?.trim(),
    };
  };

  /**
   * Transformes role permissions to abilities.
   */
  transformRoleAbility = (permissions) => {
    return permissions
      .filter((permission) => permission.value)
      .map((permission) => ({
        subject: permission.subject,
        action: permission.ability,
      }));
  };

  /**
   * Retrieve the boot abilities.
   * @returns {Promise<IRoleAbility[]>}
   */
  private getBootAbilities = async (): Promise<IRoleAbility[]> => {
    const authorizedUser = await this.tenancyContext.getSystemUser();

    const tenantUser = await this.tenantUserModel()
      .query()
      .findOne('systemUserId', authorizedUser.id)
      .withGraphFetched('role.permissions')
      .throwIfNotFound();

    return tenantUser.role.slug === 'admin'
      ? [{ subject: 'all', action: 'manage' }]
      : this.transformRoleAbility(tenantUser.role.permissions);
  };
}
