import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { ClsModule, ClsService } from 'nestjs-cls';
import { setImmediate } from 'node:timers/promises';
import { events } from '@/common/events/events';
import { EntityRepository } from '@/common/repository/EntityRepository';
import { TwoFactorPolicyService } from '@/modules/Auth/two-factor/TwoFactorPolicy.service';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';
import { FeaturesConfigure } from '@/modules/Features/FeaturesConfigure';
import { FeaturesConfigureManager } from '@/modules/Features/FeaturesConfigureManager';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import { FeaturesSettingsDriver } from '@/modules/Features/FeaturesSettingsDriver';
import { CommandOrganizationValidators } from '@/modules/Organization/commands/CommandOrganizationValidators.service';
import { UpdateOrganizationService } from '@/modules/Organization/commands/UpdateOrganization.service';
import { SaveSettingsService } from '@/modules/Settings/commands/SaveSettings.service';
import { SETTINGS_PROVIDER } from '@/modules/Settings/Settings.types';
import { SettingsStore } from '@/modules/Settings/SettingsStore';
import { SmsNotificationSettingsService } from '@/modules/Settings/SmsNotificationSettings.service';
import { TenantMetadata } from '@/modules/System/models/TenantMetadataModel';
import { TenantModel } from '@/modules/System/models/TenantModel';
import { TenantRepository } from '@/modules/System/repositories/Tenant.repository';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { EventTrackerModule } from '../EventTracker.module';
import { EventTrackerService } from '../EventTracker.service';
import { POSTHOG_PROVIDER } from '../PostHog.constants';
import { PostHogModule } from '../postHog.module';

const capture = jest.fn();
const tenancy = {
  getTenant: jest.fn().mockResolvedValue({
    id: 22,
    metadata: { language: 'en', address: { city: 'London' } },
  }),
  getSystemUser: jest.fn().mockResolvedValue({ id: 11 }),
};

@Module({
  providers: [
    EventTrackerService,
    { provide: TenancyContext, useValue: tenancy },
    { provide: POSTHOG_PROVIDER, useValue: { capture } },
  ],
  exports: [EventTrackerService],
})
class TestPostHogModule {}

/** Exercise real save commands and registered listeners without sending analytics. */
describe('Preference change tracking', () => {
  let moduleRef: TestingModule;
  const store = new SettingsStore(new EntityRepository());
  const save = jest.spyOn(store, 'save').mockResolvedValue(undefined);
  const saveMetadata = jest.fn();
  const policyUpdate = {
    patch: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    whereNot: jest.fn(),
  };

  /** Wire the production event module to a local capture spy. */
  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        EventEmitterModule.forRoot(),
        ClsModule.forRoot({ global: true }),
        EventTrackerModule,
      ],
      providers: [
        SaveSettingsService,
        SmsNotificationSettingsService,
        UpdateOrganizationService,
        TwoFactorPolicyService,
        { provide: TenantModel.name, useValue: {} },
        {
          provide: TenantMetadata.name,
          useValue: { query: jest.fn().mockReturnValue(policyUpdate) },
        },
        { provide: TenancyContext, useValue: tenancy },
        ConfigService,
        FeaturesConfigure,
        FeaturesConfigureManager,
        FeaturesManager,
        FeaturesSettingsDriver,
        {
          provide: EnterpriseLicenseService,
          useValue: { hasAccess: jest.fn().mockReturnValue(true) },
        },
        {
          provide: SETTINGS_PROVIDER,
          useValue: jest.fn().mockResolvedValue(store),
        },
        { provide: TenantRepository, useValue: { saveMetadata } },
        { provide: CommandOrganizationValidators, useValue: {} },
      ],
    })
      .overrideModule(PostHogModule)
      .useModule(TestPostHogModule)
      .compile();
    await moduleRef.init();
  });

  /** Start each edit with a fresh workspace. */
  beforeEach(() => {
    store.resetMetadata();
    jest.clearAllMocks();
  });

  /** Release the listeners and test doubles. */
  afterAll(async () => {
    jest.restoreAllMocks();
    await moduleRef.close();
  });

  /** Run an edit as the signed-in workspace member. */
  async function edit(action: () => Promise<unknown>) {
    const cls = moduleRef.get(ClsService);
    await cls.run(
      /** Supply the authenticated request identity. */
      async () => {
        cls.set('userId', 11);
        await action();
      },
    );
  }

  /** Check the entire payload so an accidental value or DTO leak fails the test. */
  function expectChange(
    preferenceGroup: string,
    preferenceKey: string,
    enabled?: boolean,
  ) {
    expect(capture).toHaveBeenCalledWith({
      event: 'Preference changed',
      distinctId: 'tenant-22-user-11',
      properties: {
        tenantId: 22,
        userId: 11,
        preferenceGroup,
        preferenceKey,
        ...(enabled !== undefined && { enabled }),
      },
    });
  }

  /** Form submissions include unchanged fields and defaults that have no row yet. */
  it('captures only effective changes and resolves the actor once per save', async () => {
    store.set({ group: 'items', key: 'preferred_sell_account', value: 12 });
    const options = [
      { group: 'items', key: 'preferred_sell_account', value: '12' },
      { group: 'items', key: 'item_images_enabled', value: '0' },
      { group: 'features', key: 'budgeting', value: '1' },
      { group: 'features', key: 'sales_tax', value: '0' },
      { group: 'sales_invoices', key: 'customer_notes', value: '' },
      {
        group: 'sales_invoices',
        key: 'terms_conditions',
        value: 'Private terms',
      },
      { group: 'sms-integration', key: 'twilio_auth_token', value: 'secret' },
    ];
    /** Save the same form twice to check idempotence. */
    const submit = () =>
      moduleRef.get(SaveSettingsService).saveSettings({ options });
    await edit(submit);
    await edit(submit);

    expect(save).toHaveBeenCalledTimes(2);
    expect(capture).toHaveBeenCalledTimes(3);
    expectChange('features', 'sales_tax', false);
    expectChange('sales_invoices', 'terms_conditions');
    expectChange('sms-integration', 'twilio_auth_token');
    expect(tenancy.getTenant).toHaveBeenCalledTimes(1);
    expect(tenancy.getSystemUser).toHaveBeenCalledTimes(1);
  });

  /** Compare the final value of a repeated key with the original typed setting. */
  it('ignores reverted edits and keeps the existing accounting basis notification', async () => {
    const basis = {
      group: 'organization',
      key: 'accounting_basis',
      value: 'accrual',
    };
    const images = { group: 'items', key: 'item_images_enabled' };
    store.set(basis);
    store.set({ ...images, value: true });
    const invalidate = jest.fn();
    moduleRef
      .get(EventEmitter2)
      .once(events.settings.accountingBasisUpdated, invalidate);
    await edit(
      /** Include both an intermediate switch value and an unchanged accounting basis. */
      () =>
        moduleRef.get(SaveSettingsService).saveSettings({
          options: [
            basis,
            { ...images, value: '0' },
            { ...images, value: '1' },
          ],
        }),
    );
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(capture).not.toHaveBeenCalled();
  });

  /** Missing row size defaults to small and number generation defaults to manual. */
  it('compares list and numbering preferences with their defaults', async () => {
    await edit(
      /** Select the existing row size and enable auto-increment for the first time. */
      () =>
        moduleRef.get(SaveSettingsService).saveSettings({
          options: [
            { group: 'items', key: 'table_size', value: 'small' },
            { group: 'sales_invoices', key: 'auto_increment', value: true },
          ],
        }),
    );
    expect(capture).toHaveBeenCalledTimes(1);
    expectChange('sales_invoices', 'auto_increment', true);
  });

  /** Rejected and failed writes must never count as preference changes. */
  it('ignores invalid options and storage errors', async () => {
    const service = moduleRef.get(SaveSettingsService);
    const option = { group: 'items', key: 'item_images_enabled', value: '1' };
    await edit(
      /** Exercise validation and persistence failures in an authenticated context. */
      async () => {
        await expect(
          service.saveSettings({
            options: [option, { ...option, key: 'unknown' }],
          }),
        ).rejects.toThrow('OPTIONS.KEY.NOT.DEFINED');
        expect(save).not.toHaveBeenCalled();
        save.mockRejectedValueOnce(new Error('write failed'));
        await expect(
          service.saveSettings({ options: [option] }),
        ).rejects.toThrow('write failed');
      },
    );
    expect(capture).not.toHaveBeenCalled();
  });

  /** General and branding update only the supplied organization fields. */
  it('compares organization metadata without sending tax, address or logo data', async () => {
    const service = moduleRef.get(UpdateOrganizationService);
    await edit(
      /** Include a structurally equal address and a separate partial branding request. */
      async () => {
        await service.execute({
          language: 'en',
          address: { city: 'London' },
          taxNumber: 'private',
        });
        await service.execute({ logoKey: 'private/file' });
      },
    );
    expect(capture).toHaveBeenCalledTimes(2);
    expectChange('organization', 'tax_number');
    expectChange('branding', 'logo_key');
  });

  /** SMS defaults and templates are managed separately from ordinary settings. */
  it('tracks SMS switches and template changes without disclosing the message', async () => {
    const sms = moduleRef.get(SmsNotificationSettingsService);
    const key = 'customer-balance';
    const { defaultSmsMessage } = await sms.getSmsNotification(key);
    await edit(
      /** Submit the default template first and then a custom message. */
      async () => {
        await sms.editSmsNotification(key, {
          isNotificationEnabled: true,
          messageText: defaultSmsMessage,
        });
        await sms.editSmsNotification(key, {
          isNotificationEnabled: true,
          messageText: 'Private reminder',
        });
      },
    );
    expect(capture).toHaveBeenCalledTimes(2);
    expectChange(
      'sms-notification',
      'sms-notification-enable.customer-balance',
      true,
    );
    expectChange('sms-notification', 'sms-message.customer-balance');
  });

  /** Feature activation uses dedicated transactional commands outside the settings API. */
  it('counts branch and warehouse activations only after commit', async () => {
    const emitter = moduleRef.get(EventEmitter2);
    await edit(
      /** Simulate one rolled-back activation followed by two successful ones. */
      async () => {
        await emitter.emitAsync(events.branch.onActivated, {
          trx: { executionPromise: Promise.reject(new Error('rollback')) },
        });
        const trx = { executionPromise: Promise.resolve() };
        await emitter.emitAsync(events.branch.onActivated, { trx });
        await emitter.emitAsync(events.warehouse.onActivated, { trx });
        await setImmediate();
      },
    );
    expect(capture).toHaveBeenCalledTimes(2);
    expectChange('features', 'branches', true);
    expectChange('features', 'warehouses', true);
  });

  /** Changes to the organization security policy must never disclose its state. */
  it('records only the field name for a changed two-factor requirement', async () => {
    const policy = moduleRef.get(TwoFactorPolicyService);
    policyUpdate.whereNot.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    await edit(
      /** Submit the same requirement twice. */
      async () => {
        await policy.setRequired(22, 'org', true);
        await policy.setRequired(22, 'org', true);
      },
    );
    expect(policyUpdate.whereNot).toHaveBeenCalledWith(
      'requireTwoFactor',
      true,
    );
    expect(capture).toHaveBeenCalledTimes(1);
    expectChange('organization', 'require_two_factor');
  });

  /** Isolate identity lookup failures from a successful write. */
  it('keeps the save successful when tracking fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    tenancy.getSystemUser.mockRejectedValueOnce(
      new Error('private lookup failure'),
    );
    await edit(
      /** Save a change that normally produces an event. */
      () =>
        moduleRef.get(SaveSettingsService).saveSettings({
          options: [{ group: 'items', key: 'item_images_enabled', value: '1' }],
        }),
    );
    expect(save).toHaveBeenCalledTimes(1);
    expect(capture).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      'Could not track PostHog preference changes.',
    );
  });
});
