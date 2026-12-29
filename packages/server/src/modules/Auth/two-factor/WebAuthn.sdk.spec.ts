import {
  confirmWebAuthnRecoveryCodes,
  confirmWebAuthnRegistration,
  createApiFetcher,
  fetchWebAuthnCredentials,
  passkeySigninOptions,
  passkeySigninVerify,
  renameWebAuthnCredential,
  startWebAuthnDelete,
  startWebAuthnGoogleReauth,
  startWebAuthnRecoveryCodes,
  startWebAuthnRegisterReauth,
  startWebAuthnRegistration,
} from '@bigcapital/sdk-ts';

describe('WebAuthn @bigcapital/sdk-ts contract with default createApiFetcher()', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const mockWireResponse = (body: unknown) => {
    const fetchMock = jest.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    global.fetch = fetchMock as any;
    return fetchMock;
  };

  it('normalizes snake_case wire responses to camelCase for passkey and WebAuthn helpers using the default fetcher', async () => {
    // Default fetcher leaves disableCamelCaseTransform: true for legacy callers.
    const fetcher = createApiFetcher({ baseUrl: 'https://books.example.com' });

    mockWireResponse({
      challenge_token: 'pk-tok',
      options_json: '{"challenge":"abc"}',
    });
    const pkOpts = await passkeySigninOptions(fetcher, { rememberMe: true });
    expect(pkOpts).toEqual({
      challengeToken: 'pk-tok',
      optionsJson: '{"challenge":"abc"}',
    });

    mockWireResponse({
      token: 'jwt-1',
      user_id: 7,
      tenant_id: 3,
      organization_id: 'org-1',
    });
    const pkSignin = await passkeySigninVerify(fetcher, {
      challengeToken: 'pk-tok',
      credentialJson: '{}',
    });
    expect(pkSignin).toMatchObject({
      token: 'jwt-1',
      userId: 7,
      tenantId: 3,
      organizationId: 'org-1',
    });

    mockWireResponse({
      credentials: [
        {
          id: 1,
          name: 'Touch ID',
          device_type: 'multiDevice',
          backed_up: true,
          transports: ['internal'],
          last_used_at: '2026-11-29T00:00:00Z',
          created_at: '2026-11-28T00:00:00Z',
        },
      ],
      recovery_codes_remaining: 8,
      has_password: false,
      totp_enabled: false,
      google_reauth_available: true,
    });
    const listed = await fetchWebAuthnCredentials(fetcher);
    expect(listed).toEqual({
      credentials: [
        {
          id: 1,
          name: 'Touch ID',
          deviceType: 'multiDevice',
          backedUp: true,
          transports: ['internal'],
          lastUsedAt: '2026-11-29T00:00:00Z',
          createdAt: '2026-11-28T00:00:00Z',
        },
      ],
      recoveryCodesRemaining: 8,
      hasPassword: false,
      totpEnabled: false,
      googleReauthAvailable: true,
    });

    mockWireResponse({ redirect_url: '/api/auth/google?reauth=tok' });
    expect(await startWebAuthnGoogleReauth(fetcher)).toEqual({
      redirectUrl: '/api/auth/google?reauth=tok',
    });

    mockWireResponse({
      challenge_token: 'reauth-tok',
      options_json: '{"challenge":"reauth"}',
    });
    expect(await startWebAuthnRegisterReauth(fetcher)).toEqual({
      challengeToken: 'reauth-tok',
      optionsJson: '{"challenge":"reauth"}',
    });

    mockWireResponse({
      challenge_token: 'reg-tok',
      options_json: '{"challenge":"reg"}',
    });
    expect(await startWebAuthnRegistration(fetcher, {})).toEqual({
      challengeToken: 'reg-tok',
      optionsJson: '{"challenge":"reg"}',
    });

    mockWireResponse({
      credential: {
        id: 2,
        name: 'YubiKey',
        device_type: 'singleDevice',
        backed_up: false,
        transports: ['usb'],
        last_used_at: null,
        created_at: '2026-11-29T00:00:00Z',
      },
      recovery_codes: ['aaaa-bbbb-cccc-dddd'],
    });
    expect(
      await confirmWebAuthnRegistration(fetcher, {
        challengeToken: 'reg-tok',
        name: 'YubiKey',
        credentialJson: '{}',
      }),
    ).toEqual({
      credential: {
        id: 2,
        name: 'YubiKey',
        deviceType: 'singleDevice',
        backedUp: false,
        transports: ['usb'],
        lastUsedAt: null,
        createdAt: '2026-11-29T00:00:00Z',
      },
      recoveryCodes: ['aaaa-bbbb-cccc-dddd'],
    });

    mockWireResponse({
      id: 2,
      name: 'Renamed',
      device_type: 'singleDevice',
      backed_up: false,
      transports: ['usb'],
      last_used_at: null,
      created_at: '2026-11-29T00:00:00Z',
    });
    expect(
      await renameWebAuthnCredential(fetcher, 2, { name: 'Renamed' }),
    ).toMatchObject({ id: 2, name: 'Renamed', deviceType: 'singleDevice' });

    mockWireResponse({
      challenge_token: 'del-tok',
      options_json: '{"challenge":"del"}',
    });
    expect(await startWebAuthnDelete(fetcher, 2)).toEqual({
      challengeToken: 'del-tok',
      optionsJson: '{"challenge":"del"}',
    });

    mockWireResponse({
      challenge_token: 'rc-tok',
      options_json: '{"challenge":"rc"}',
    });
    expect(await startWebAuthnRecoveryCodes(fetcher)).toEqual({
      challengeToken: 'rc-tok',
      optionsJson: '{"challenge":"rc"}',
    });

    mockWireResponse({ recovery_codes: ['1111-2222-3333-4444'] });
    expect(
      await confirmWebAuthnRecoveryCodes(fetcher, {
        challengeToken: 'rc-tok',
        credentialJson: '{}',
      }),
    ).toEqual({ recoveryCodes: ['1111-2222-3333-4444'] });
  });
});
