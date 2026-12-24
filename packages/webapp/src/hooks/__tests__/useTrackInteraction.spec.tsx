import { renderToStaticMarkup } from 'react-dom/server';
import { useAuthOrganizationId, useAuthToken } from '../state/authentication';
import { useInteractionSender } from '../useTrackInteraction';

jest.mock(
  '../state/authentication',
  /** Supply only the authenticated headers without a browser session. */
  () => ({ useAuthToken: jest.fn(), useAuthOrganizationId: jest.fn() }),
);

/** Render a component that exposes its configured sender outside the render phase. */
function sender(enabled: boolean) {
  let send: ReturnType<typeof useInteractionSender>;
  /** Resolve the real hook once per configuration. */
  function Source() {
    send = useInteractionSender(enabled);
    return null;
  }
  renderToStaticMarkup(<Source />);
  return send!;
}

/** Start with a fully authenticated dashboard and intercept all network traffic. */
beforeEach(() => {
  jest.mocked(useAuthToken).mockReturnValue('test');
  jest.mocked(useAuthOrganizationId).mockReturnValue('workspace');
  jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status: 204 }));
});

/** Release the request spy for the next test. */
afterEach(() => {
  jest.restoreAllMocks();
});

/** Missing configuration or an incomplete session disables the entire interaction request. */
it('sends nothing when disabled, logged out or between workspaces', () => {
  sender(false)('Audit log viewed');
  jest.mocked(useAuthToken).mockReturnValueOnce('');
  sender(true)('Workspace switched');
  jest.mocked(useAuthOrganizationId).mockReturnValueOnce('');
  sender(true)('Upgrade clicked');
  expect(fetch).not.toHaveBeenCalled();
});

/** The interaction body is reconstructed from known fields, never copied from an application model. */
it('allows only summary metadata and supplies the workspace in authenticated headers', () => {
  const details = { count: 4, filename: 'sensitive', tenantId: 42, userId: 21 };
  sender(true)('Documents bulk downloaded', details);
  expect(fetch).toHaveBeenCalledWith('/api/interactions', {
    method: 'POST',
    keepalive: true,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer test',
      'organization-id': 'workspace',
    },
    body: JSON.stringify({ event: 'Documents bulk downloaded', count: 4 }),
  });
});

/** A failed request must not trigger a retry or a rejected application action. */
it('does not wait for the network or retry when offline', async () => {
  jest.mocked(fetch).mockRejectedValueOnce(new Error('Offline'));
  expect(
    sender(true)('Upgrade clicked', { surface: 'license' }),
  ).toBeUndefined();
  await Promise.resolve();
  expect(fetch).toHaveBeenCalledTimes(1);
});
