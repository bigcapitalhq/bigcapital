import { Features, IFeatureConfiugration } from '@/common/types/Features';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class FeaturesConfigure {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Lists the default switch values and license requirements for all features.
   * @returns {IFeatureConfiugration[]}
   */
  getConfigure(): IFeatureConfiugration[] {
    return [
      {
        name: Features.BRANCHES,
        defaultValue: false,
      },
      {
        name: Features.WAREHOUSES,
        defaultValue: false,
      },
      {
        name: Features.BankSyncing,
        defaultValue: this.configService.get('bankfeed.enabled') ?? false,
      },
      {
        name: Features.LANDED_COST,
        enterprise: true,
        defaultValue: false,
      },
      {
        name: Features.SMS_NOTIFICATIONS,
        defaultValue: false,
      },
      {
        name: Features.SALES_TAX,
        defaultValue: true,
      },
      {
        name: Features.TRACKING_CATEGORIES,
        defaultValue: false,
      },
      {
        name: Features.RECURRING_JOURNALS,
        enterprise: true,
        defaultValue: false,
      },
      {
        name: Features.BATCH_TRACKING,
        enterprise: true,
        defaultValue: false,
      },
      {
        name: Features.BUDGETING,
        enterprise: true,
        defaultValue: true,
      },
      {
        name: Features.AUDIT_LOGS,
        enterprise: true,
        defaultValue: true,
      },
      {
        name: Features.MANUAL_JOURNAL_TEMPLATES,
        enterprise: true,
        defaultValue: true,
      },
      {
        name: Features.WORKSPACES,
        enterprise: true,
        defaultValue: true,
      },
      {
        name: Features.WOOCOMMERCE,
        enterprise: true,
        defaultValue: true,
      },
      {
        name: Features.STRIPE_SALES_CHANNEL,
        enterprise: true,
        defaultValue: true,
      },
      {
        name: Features.SHOPIFY,
        enterprise: true,
        defaultValue: true,
      },
    ];
  }
}
