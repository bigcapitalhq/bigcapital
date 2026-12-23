import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityRepository } from '@/common/repository/EntityRepository';
import { Features } from '@/common/types/Features';
import { events } from '@/common/events/events';
import { DeploymentMode } from '@/utils/deployment';
import { SettingsStore } from '../Settings/SettingsStore';
import { SaveSettingsService } from '../Settings/commands/SaveSettings.service';
import { GetSettingsService } from '../Settings/queries/GetSettings.service';
import { EnterpriseLicenseService } from './EnterpriseLicense.service';
import type { EnterpriseLicenseKeyStore } from './EnterpriseLicenseKeyStore';
import { EnterpriseLicenseClient } from './EnterpriseLicenseClient';
import { EnterpriseLicenseStatus } from './EnterpriseLicenseStatus';
import { FeaturesConfigure } from '../Features/FeaturesConfigure';
import { FeaturesConfigureManager } from '../Features/FeaturesConfigureManager';
import { FeaturesSettingsDriver } from '../Features/FeaturesSettingsDriver';
import { FeaturesManager } from '../Features/FeaturesManager';

const mockKey = 'BIGCAPITAL-ENTERPRISE-TEST';

const legacySetting = { group: 'enterprise', key: 'license_key' };

/** Start each installation in self-hosted mode independently of the developer's environment. */
beforeEach(() => {
  jest.replaceProperty(process, 'env', {
    ...process.env,
    DEPLOYMENT_MODE: DeploymentMode.SelfHosted,
  });
});
afterEach(jest.restoreAllMocks);

/** Simulates one shared credential with atomic updates across requests. */
function keyStore() {
  let saved: string | null = null;
  return {
    /** Reads only the shared encrypted credential. */
    read: jest.fn(async () => saved),
    /** Removes only the matching encrypted credential. */
    remove: jest.fn(async (expected: string) => {
      if (saved !== expected) return false;
      saved = null;
      return true;
    }),
    /** Accepts a write only if no competing activation has changed the key. */
    replace: jest.fn(async (previous: string | null, encrypted: string) => {
      if (saved !== previous) return false;
      saved = encrypted;
      return true;
    }),
  };
}

/** Builds an installation whose organizations share one license and separate settings. */
function featureContext(keys = keyStore()) {
  const config = new ConfigService({
    jwt: { secret: 'test-only-jwt-secret' },
  });
  const emitter = new EventEmitter2();
  const notify = jest.spyOn(emitter, 'emit');
  const client = new EnterpriseLicenseClient();
  jest.spyOn(client, 'validate').mockImplementation(
    /** Only the test installation accepts this key without an HTTP request. */
    async (key) => key === mockKey,
  );
  const status = new EnterpriseLicenseStatus(emitter);
  const license = new EnterpriseLicenseService(
    config,
    keys as unknown as EnterpriseLicenseKeyStore,
    client,
    status,
  );

  /** Opens a new tenant's settings and feature services on this server. */
  function organization() {
    const store = new SettingsStore(new EntityRepository());
    const save = jest.spyOn(store, 'save').mockResolvedValue(undefined);
    const settings = jest.fn().mockResolvedValue(store);
    const catalog = new FeaturesConfigure(config);
    const driver = new FeaturesSettingsDriver(
      new FeaturesConfigureManager(catalog),
      catalog,
      license,
      settings,
    );
    const features = new FeaturesManager(driver);
    const update = new SaveSettingsService(settings, emitter, features);
    const read = new GetSettingsService(settings, config);
    return { store, save, features, update, read };
  }
  return {
    ...organization(),
    organization,
    license,
    keys,
    client,
    status,
    notify,
  };
}

/** Verifies the interaction between deployment configuration, licensing, and feature switches. */
describe('Enterprise feature access', () => {
  /** A license lock must take precedence over defaults and previously enabled features. */
  it('locks Enterprise features while leaving ordinary features available', async () => {
    const { store, features } = featureContext();
    store.set({ group: 'features', key: Features.LANDED_COST, value: true });
    const snapshot = await features.getSnapshot();
    expect(snapshot.enterpriseLicenseActive).toBe(false);
    for (const name of [
      Features.LANDED_COST,
      Features.BATCH_TRACKING,
      Features.BUDGETING,
      Features.RECURRING_JOURNALS,
      Features.AUDIT_LOGS,
      Features.MANUAL_JOURNAL_TEMPLATES,
      Features.WORKSPACES,
      Features.WOOCOMMERCE,
      Features.SHOPIFY,
      Features.STRIPE_SALES_CHANNEL,
    ]) {
      expect(snapshot.features).toContainEqual({
        name,
        isLocked: true,
        isAccessible: false,
        defaultAccessible: false,
      });
      await expect(features.accessible(name)).resolves.toBe(false);
    }
    await expect(features.accessible(Features.SALES_TAX)).resolves.toBe(true);
  });

  /** Invalid keys cannot grant or revoke access and the key is never stored in plaintext. */
  it('activates all existing and future organizations while preserving explicit choices', async () => {
    const { license, features, save, store, read, keys, organization, notify } =
      featureContext();
    const existing = organization();
    await expect(
      existing.features.accessible(Features.BUDGETING),
    ).resolves.toBe(false);
    store.set({ group: 'features', key: Features.BUDGETING, value: false });
    store.set({ group: 'features', key: Features.LANDED_COST, value: true });

    await expect(license.validateAndActivate('invalid')).resolves.toBe(false);
    expect(save).not.toHaveBeenCalled();
    await expect(license.validateAndActivate(`  ${mockKey} `)).resolves.toBe(
      true,
    );
    await expect(license.validateAndActivate(mockKey)).resolves.toBe(true);
    await expect(license.validateAndActivate('invalid')).resolves.toBe(false);
    expect(save).not.toHaveBeenCalled();
    expect(keys.replace).toHaveBeenCalledTimes(1);
    expect(await keys.read()).not.toContain(mockKey);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(
      events.settings.enterpriseLicenseChanged,
    );
    await expect(
      existing.features.accessible(Features.BUDGETING),
    ).resolves.toBe(true);
    const later = organization();
    expect((await later.features.getSnapshot()).enterpriseLicenseActive).toBe(
      true,
    );
    await expect(later.features.accessible(Features.BUDGETING)).resolves.toBe(
      true,
    );
    expect(existing.store.all()).toEqual([]);
    expect(later.store.all()).toEqual([]);
    expect(await read.execute()).not.toContainEqual(
      expect.objectContaining(legacySetting),
    );
    expect((await features.getSnapshot()).enterpriseLicenseActive).toBe(true);
    await expect(features.accessible(Features.BUDGETING)).resolves.toBe(false);
    await expect(features.accessible(Features.LANDED_COST)).resolves.toBe(true);
    await expect(features.accessible(Features.AUDIT_LOGS)).resolves.toBe(true);
    await expect(features.accessible(Features.BATCH_TRACKING)).resolves.toBe(
      false,
    );
    await expect(
      featureContext().features.accessible(Features.AUDIT_LOGS),
    ).resolves.toBe(false);
  });

  /** A local revocation must survive refresh and leave organization settings intact. */
  it('requires the current key to revoke access for every organization', async () => {
    const { license, keys, organization, store, notify } = featureContext();
    const other = organization();
    await license.validateAndActivate(mockKey);
    store.set({ group: 'features', key: Features.BUDGETING, value: false });
    const before = store.all();
    expect(await license.revoke('wrong')).toBe(false);
    expect(keys.remove).not.toHaveBeenCalled();
    keys.remove.mockResolvedValueOnce(false);
    await expect(license.revoke(mockKey)).rejects.toThrow(ConflictException);
    expect(license.isActive()).toBe(true);
    expect(await license.revoke(mockKey)).toBe(true);
    expect(await keys.read()).toBeNull();
    await license.revalidate();
    expect(await other.features.accessible(Features.BUDGETING)).toBe(false);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(store.all()).toEqual(before);
    expect(await license.validateAndActivate(mockKey)).toBe(true);
  });

  /** Public settings must never allow users to forge a license or enable a locked feature. */
  it('rejects locked options before applying any settings in the same request', async () => {
    const { update, features, store, save } = featureContext();
    const ordinary = { group: 'features', key: Features.SALES_TAX, value: '0' };
    for (const option of [
      { ...legacySetting, value: 'active' },
      { group: 'enterprise', key: 'license_status', value: 'active' },
      { group: 'features', key: Features.BUDGETING, value: '1' },
    ]) {
      await expect(
        update.saveSettings({ options: [ordinary, option] }),
      ).rejects.toThrow(ForbiddenException);
    }
    await expect(features.turnOn(Features.BATCH_TRACKING)).rejects.toThrow(
      ForbiddenException,
    );
    expect(store.all()).toEqual([]);
    expect(save).not.toHaveBeenCalled();
    await update.saveSettings({ options: [ordinary] });
    expect(save).toHaveBeenCalledTimes(1);
  });

  /** Saved Enterprise switches must still be booleans when they are loaded again. */
  it('persists authorized switch changes and respects disabled features', async () => {
    const { license, features, store, save } = featureContext();
    await license.validateAndActivate(mockKey);
    for (const key of [
      Features.AUDIT_LOGS,
      Features.MANUAL_JOURNAL_TEMPLATES,
      Features.WORKSPACES,
      Features.WOOCOMMERCE,
      Features.SHOPIFY,
      Features.STRIPE_SALES_CHANNEL,
    ]) {
      await expect(features.accessible(key)).resolves.toBe(true);
      save.mockClear();
      await features.turnOff(key);
      expect(save).toHaveBeenCalledTimes(1);
      expect(
        store.mapMetadata({ group: 'features', key, value: '0' }).value,
      ).toBe(false);
      await expect(features.accessible(key)).resolves.toBe(false);
      await features.turnOn(key);
      expect(save).toHaveBeenCalledTimes(2);
      await expect(features.accessible(key)).resolves.toBe(true);
    }
  });

  /** Organizations can disable one connector without disabling the other. */
  it('resolves Shopify and WooCommerce independently on a licensed server', async () => {
    const { license, features } = featureContext();
    await license.validateAndActivate(mockKey);
    await features.turnOff(Features.WOOCOMMERCE);
    await expect(features.accessible(Features.WOOCOMMERCE)).resolves.toBe(
      false,
    );
    await expect(features.accessible(Features.SHOPIFY)).resolves.toBe(true);
    await features.turnOn(Features.WOOCOMMERCE);
    await features.turnOff(Features.SHOPIFY);
    await expect(features.accessible(Features.WOOCOMMERCE)).resolves.toBe(true);
    await expect(features.accessible(Features.SHOPIFY)).resolves.toBe(false);
  });

  /** Cloud retains the feature catalog defaults and organization-specific switches. */
  it('keeps Cloud switches configurable without a self-hosted license', async () => {
    process.env.DEPLOYMENT_MODE = DeploymentMode.Cloud;
    const { license, features, store } = featureContext();
    store.set({ ...legacySetting, value: 'active' });
    store.set({ group: 'features', key: Features.AUDIT_LOGS, value: false });
    expect((await features.getSnapshot()).enterpriseLicenseActive).toBe(false);
    await expect(features.accessible(Features.BUDGETING)).resolves.toBe(true);
    await expect(features.accessible(Features.AUDIT_LOGS)).resolves.toBe(false);
    await expect(
      features.turnOn(Features.BATCH_TRACKING),
    ).resolves.toBeUndefined();
    await expect(license.revoke(mockKey)).rejects.toThrow(ForbiddenException);
    await expect(license.validateAndActivate(mockKey)).rejects.toThrow(
      ForbiddenException,
    );
  });
});

/** Verifies saved-key rechecks use the same feature gates as manual activation. */
describe('Enterprise license revalidation', () => {
  /** A restart must never restore access from the credential or from legacy tenant fields. */
  it('requires fresh validation on startup, then revokes and renews access for all organizations', async () => {
    const first = featureContext();
    await first.license.validateAndActivate(mockKey);
    const encryptedKey = await first.keys.read();
    expect(encryptedKey.split('.')).toHaveLength(5);
    const {
      store,
      read,
      license,
      keys,
      features,
      organization,
      client,
      notify,
    } = featureContext(first.keys);
    const another = organization();
    store.set({ ...legacySetting, value: encryptedKey });
    store.set({ group: 'enterprise', key: 'license_status', value: 'active' });
    store.set({ group: 'features', key: Features.BUDGETING, value: false });
    const before = store.all();
    expect(await read.execute()).not.toContainEqual(
      expect.objectContaining({ group: 'enterprise' }),
    );
    expect(license.isActive()).toBe(false);
    const validate = jest
      .spyOn(client, 'validate')
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    for (const active of [true, false, true]) {
      await license.revalidate();
      expect(license.isActive()).toBe(active);
      await expect(features.accessible(Features.AUDIT_LOGS)).resolves.toBe(
        active,
      );
      await expect(
        another.features.accessible(Features.BUDGETING),
      ).resolves.toBe(active);
      await expect(features.accessible(Features.BUDGETING)).resolves.toBe(
        false,
      );
    }
    expect(validate).toHaveBeenCalledTimes(3);
    expect(validate).toHaveBeenCalledWith(mockKey);
    expect(notify).toHaveBeenCalledTimes(3);
    expect(keys.replace).toHaveBeenCalledTimes(1);
    expect(await keys.read()).toBe(encryptedKey);
    expect(store.all()).toEqual(before);
  });

  /** An activation has to be committed before the singleton can enable features. */
  it('stays locked if saving the accepted credential fails', async () => {
    const { license, keys } = featureContext();
    keys.replace.mockRejectedValueOnce(new Error('write failed'));
    await expect(license.validateAndActivate(mockKey)).rejects.toThrow(
      'write failed',
    );
    expect(license.isActive()).toBe(false);
  });

  /** An unavailable validator cannot change the last result in this process. */
  it('stays locked on a cold outage and preserves access after a successful check', async () => {
    const initial = featureContext();
    await initial.license.validateAndActivate(mockKey);
    const { license, client, notify } = featureContext(initial.keys);
    jest
      .spyOn(client, 'validate')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(true)
      .mockRejectedValueOnce(new Error('offline'));
    await expect(license.revalidate()).rejects.toThrow('offline');
    expect(license.isActive()).toBe(false);
    await license.revalidate();
    await expect(license.revalidate()).rejects.toThrow('offline');
    expect(license.isActive()).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  /** A confirmed inactive key can be replaced for all organizations. */
  it('allows a valid replacement after revocation', async () => {
    const { license, client, keys, organization } = featureContext();
    const existing = organization();
    await license.validateAndActivate(mockKey);
    const previous = await keys.read();
    jest
      .spyOn(client, 'validate')
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    await license.revalidate();
    expect(license.isActive()).toBe(false);
    await expect(license.validateAndActivate('replacement')).resolves.toBe(
      true,
    );
    expect(await keys.read()).not.toBe(previous);
    expect(
      (await existing.features.getSnapshot()).enterpriseLicenseActive,
    ).toBe(true);
  });

  /** A tenant editor cannot use a different valid key to displace an active license. */
  it('protects an active installation against replacement, including after restart', async () => {
    const { license, keys, client } = featureContext();
    await license.validateAndActivate(mockKey);
    jest.spyOn(client, 'validate').mockResolvedValue(true);
    await expect(license.validateAndActivate('other')).rejects.toThrow(
      ConflictException,
    );
    const restarted = featureContext(keys);
    jest.spyOn(restarted.client, 'validate').mockResolvedValue(true);
    await expect(
      restarted.license.validateAndActivate('other'),
    ).rejects.toThrow(ConflictException);
    expect(keys.replace).toHaveBeenCalledTimes(1);
    expect(license.isActive()).toBe(true);
  });

  /** Slow validation cannot undo a more recent removal. */
  it('rejects an activation that overlapped revocation', async () => {
    const { license, client } = featureContext();
    await license.validateAndActivate(mockKey);
    jest.spyOn(client, 'validate').mockImplementationOnce(
      /** Revoke the key while validation is in flight. */
      async () => license.revoke(mockKey),
    );
    await expect(license.validateAndActivate(mockKey)).rejects.toThrow(
      ConflictException,
    );
    expect(license.isActive()).toBe(false);
  });

  /** Two activation requests for the same license converge on one stored key. */
  it('accepts concurrent activation of the same license', async () => {
    const { license, keys } = featureContext();
    await expect(
      Promise.all([
        license.validateAndActivate(mockKey),
        license.validateAndActivate(mockKey),
      ]),
    ).resolves.toEqual([true, true]);
    expect(await keys.read()).toBeTruthy();
    expect(license.isActive()).toBe(true);
  });

  /** An older, delayed validation response cannot revoke the replacement license. */
  it('ignores an outdated answer if the stored key changes', async () => {
    const { license, keys, client } = featureContext();
    await license.validateAndActivate(mockKey);
    const encryptedKey = await keys.read();
    jest.spyOn(client, 'validate').mockImplementationOnce(
      /** Simulates a replacement completing while the old key is being checked. */
      async () => {
        await keys.replace(encryptedKey, 'replacement');
        return false;
      },
    );
    await license.revalidate();
    expect(license.isActive()).toBe(true);
  });

  /** Missing credentials and malformed ciphertext cannot authorize the server. */
  it('locks without calling the licensing server for missing or unreadable keys', async () => {
    const { license, keys, client, status } = featureContext();
    const validate = jest.spyOn(client, 'validate');
    for (const value of [null, 'active']) {
      status.setActive(true);
      keys.read.mockResolvedValue(value);
      await license.revalidate();
      expect(license.isActive()).toBe(false);
    }
    expect(validate).not.toHaveBeenCalled();
  });

  /** Cloud never contacts the licensing service, even with an existing local record. */
  it('skips the credential store and licensing API on Cloud', async () => {
    process.env.DEPLOYMENT_MODE = DeploymentMode.Cloud;
    const { license, keys, client } = featureContext();
    const validate = jest.spyOn(client, 'validate');
    await license.revalidate();
    expect(keys.read).not.toHaveBeenCalled();
    expect(validate).not.toHaveBeenCalled();
  });
});
