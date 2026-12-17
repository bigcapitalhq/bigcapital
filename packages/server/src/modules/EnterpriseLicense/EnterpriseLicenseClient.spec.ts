import { ServiceUnavailableException } from '@nestjs/common';
import { EnterpriseLicenseClient } from './EnterpriseLicenseClient';

jest.mock(
  './EnterpriseLicense.constants',
  /** Substitutes a fixed endpoint in this suite to exercise the HTTP transport. */
  () => ({ LICENSE_VALIDATION_URL: 'https://licenses.example.test/validate' }),
);

/** Checks the HTTP contract and separates a rejection from a transport error. */
describe('EnterpriseLicenseClient', () => {
  const client = new EnterpriseLicenseClient();
  afterEach(jest.restoreAllMocks);

  /** The license travels in the request body only and never follows redirects. */
  it('posts only to the fixed licensing server and respects both answers', async () => {
    const request = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ valid: true }))
      .mockResolvedValueOnce(Response.json({ valid: false }));
    await expect(client.validate('provided-key')).resolves.toBe(true);
    await expect(client.validate('provided-key')).resolves.toBe(false);
    expect(request).toHaveBeenCalledWith(
      'https://licenses.example.test/validate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: 'provided-key' }),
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
      .mockResolvedValueOnce(Response.json({ valid: 'false' }))
      .mockResolvedValueOnce(new Response('unreadable'));
    for (let i = 0; i < 4; i++) {
      await expect(client.validate('provided-key')).rejects.toThrow(
        ServiceUnavailableException,
      );
    }
  });
});
