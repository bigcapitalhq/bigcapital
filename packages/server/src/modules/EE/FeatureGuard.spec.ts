import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { ServiceErrorFilter } from '@/common/filters/service-error.filter';
import { Features } from '@/common/types/Features';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { AuthorizationGuard } from '@/modules/Roles/Authorization.guard';
import { PermissionGuard } from '@/modules/Roles/Permission.guard';
import { WorkspacesController } from '@/modules/EE/Workspaces/Workspaces.controller';
import { AuditLogsController } from './AuditLogs/AuditLogs.controller';
import { BatchDetailsReportController } from './Batches/BatchDetailsReport.controller';
import { BatchesController } from './Batches/Batches.controller';
import { BillAllocateLandedCostController } from './BillLandedCosts/LandedCost.controller';
import { BudgetVsActualController } from './BudgetVsActual/BudgetVsActual.controller';
import { BudgetsController } from './Budgets/Budgets.controller';
import { ManualJournalTemplatesController } from './ManualJournalTemplates/ManualJournalTemplates.controller';
import { RecurringJournalsController } from './RecurringJournals/RecurringJournals.controller';
import { SalesChannelsController } from './SalesChannels/WooCommerce/WooCommerceChannel.controller';
import { StripeChannelController } from './SalesChannels/Stripe/StripeChannel.controller';
import { ShopifyChannelController } from './SalesChannels/Shopify/ShopifyChannel.controller';

/** Exercises every Enterprise controller with an otherwise authorized user. */
describe('Enterprise controller feature checks', () => {
  let app: INestApplication;
  const accessible = jest.fn();

  /** Starts the real controllers with only their data sources and permissions mocked. */
  beforeAll(async () => {
    const authorized = { canActivate: jest.fn().mockReturnValue(true) };
    const module = await Test.createTestingModule({
      controllers: [
        AuditLogsController,
        BatchDetailsReportController,
        BatchesController,
        BillAllocateLandedCostController,
        BudgetVsActualController,
        BudgetsController,
        ManualJournalTemplatesController,
        RecurringJournalsController,
        SalesChannelsController,
        ShopifyChannelController,
        StripeChannelController,
        WorkspacesController,
      ],
      providers: [{ provide: FeaturesManager, useValue: { accessible } }],
    })
      .overrideGuard(AuthorizationGuard)
      .useValue(authorized)
      .overrideGuard(PermissionGuard)
      .useValue(authorized)
      .useMocker(
        /** Supplies the current user and empty lists for the allowed routes. */
        () => ({
          get: jest.fn().mockReturnValue(7),
          getWorkspaces: jest.fn().mockResolvedValue([]),
          getAuditLogs: jest.fn().mockResolvedValue([]),
          list: jest.fn().mockResolvedValue([]),
        }),
      )
      .compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new ServiceErrorFilter());
    await app.init();
  });

  /** Releases the HTTP server after the controller checks. */
  afterAll(() => app.close());

  it.each([
    ['/audit-logs', Features.AUDIT_LOGS],
    ['/manual-journal-templates', Features.MANUAL_JOURNAL_TEMPLATES],
    ['/workspaces', Features.WORKSPACES],
  ])(
    'requires the current tenant to have access to %s',
    /** Verifies that the same route follows the feature manager on each request. */
    async (path, feature) => {
      accessible.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      await request(app.getHttpServer()).get(path).expect(403);
      expect(accessible).toHaveBeenLastCalledWith(feature);
      await request(app.getHttpServer()).get(path).expect(200, []);
      expect(accessible).toHaveBeenLastCalledWith(feature);
    },
  );

  it.each([
    ['/batches', Features.BATCH_TRACKING],
    ['/reports/batch-details', Features.BATCH_TRACKING],
    ['/landed-cost/transactions', Features.LANDED_COST],
    ['/budgets', Features.BUDGETING],
    ['/reports/budget-vs-actual', Features.BUDGETING],
    ['/recurring-journals', Features.RECURRING_JOURNALS],
  ])(
    'preserves the feature-specific rejection for %s',
    /** Verifies the existing domain guards use the matching organization feature. */
    async (path, feature) => {
      accessible.mockResolvedValueOnce(false);
      await request(app.getHttpServer()).get(path).expect(400);
      expect(accessible).toHaveBeenLastCalledWith(feature);
    },
  );

  it.each([
    ['get', Features.WOOCOMMERCE, ''],
    ['post', Features.WOOCOMMERCE, '/status'],
    ['put', Features.WOOCOMMERCE, '/mappings'],
    ['post', Features.WOOCOMMERCE, '/preview'],
    ['post', Features.WOOCOMMERCE, '/records/1/action'],
    ['post', Features.WOOCOMMERCE, '/connect'],
    ['post', Features.WOOCOMMERCE, '/authorize'],
    ['post', Features.WOOCOMMERCE, '/authorize/finish'],
    ['get', Features.SHOPIFY, ''],
    ['post', Features.SHOPIFY, '/status'],
    ['put', Features.SHOPIFY, '/mappings'],
    ['post', Features.SHOPIFY, '/preview'],
    ['post', Features.SHOPIFY, '/records/1/action'],
    ['post', Features.SHOPIFY, '/connect'],
    ['post', Features.SHOPIFY, '/pair'],
    ['post', Features.SHOPIFY, '/pair/check'],
    ['get', Features.STRIPE_SALES_CHANNEL, ''],
    ['post', Features.STRIPE_SALES_CHANNEL, '/status'],
    ['put', Features.STRIPE_SALES_CHANNEL, '/mappings'],
    ['post', Features.STRIPE_SALES_CHANNEL, '/preview'],
    ['post', Features.STRIPE_SALES_CHANNEL, '/records/1/action'],
    ['post', Features.STRIPE_SALES_CHANNEL, '/connect'],
  ] as const)(
    'requires connector access for %s /sales-channels/%s%s',
    /** Deny the requested connector even when the user can access the others. */
    async (method, feature, suffix) => {
      accessible.mockClear().mockImplementationOnce(
        /** Allow only unrelated features for this request. */
        async (requested: Features) => requested !== feature,
      );
      const provider =
        feature === Features.STRIPE_SALES_CHANNEL ? 'stripe' : feature;
      await request(app.getHttpServer())
        [method]('/sales-channels/' + provider + suffix)
        .expect(403);
      expect(accessible).toHaveBeenCalledWith(feature);
    },
  );

  it.each([
    ['post', '/workspaces'],
    ['delete', '/workspaces/other'],
    ['put', '/workspaces/other/inactivate'],
    ['put', '/workspaces/other/activate'],
    ['put', '/workspaces/default'],
    ['get', '/workspaces/build/123'],
  ] as const)(
    'requires workspace access for %s %s',
    /** A disabled workspace cannot be managed through a secondary endpoint. */
    async (method, path) => {
      accessible.mockResolvedValueOnce(false);
      await request(app.getHttpServer())[method](path).expect(403);
      expect(accessible).toHaveBeenLastCalledWith(Features.WORKSPACES);
    },
  );
});
