import { ServiceUnavailableException } from '@nestjs/common';
import { EnterpriseLicenseClient } from './EnterpriseLicenseClient';

/** Exercises the fixed endpoint's HTTP contract without sending real requests. */
describe('EnterpriseLicenseClient', () => {
  const client = new EnterpriseLicenseClient();
  afterEach(jest.restoreAllMocks);

  /** The license travels in the request body only and never follows redirects. */
  it('posts the key to Bigcapital Licensing and uses only the validity flag', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        Response.json({ valid: true, features: ['workspaces'] }),
      )
      .mockResolvedValueOnce(Response.json({ valid: true, features: [] }))
      .mockResolvedValueOnce(Response.json({ valid: false, features: [] }));
    await expect(client.validate('provided-key')).resolves.toBe(true);
    await expect(client.validate('another-key')).resolves.toBe(true);
    await expect(client.validate('BIGCAPITAL-ENTERPRISE-TEST')).resolves.toBe(
      false,
    );
    expect(request).toHaveBeenCalledTimes(3);
    expect(request).toHaveBeenCalledWith(
      'https://license.bigcapital.app/api/license/validate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey: 'provided-key' }),
        redirect: 'error',
        signal: expect.any(AbortSignal),
      },
    );
  });

  /** Malformed or unreachable responses must never overwrite an activation. */
  it('reports unavailability on timeout, HTTP failure, or a malformed response', async () => {
    jest
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(Response.json({ valid: false }, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ features: ['workspaces'] }))
      .mockResolvedValueOnce(Response.json({ valid: 'false' }))
      .mockResolvedValueOnce(new Response('unreadable'));
    for (let i = 0; i < 5; i++) {
      await expect(client.validate('provided-key')).rejects.toThrow(
        ServiceUnavailableException,
      );
    }
  });
});
