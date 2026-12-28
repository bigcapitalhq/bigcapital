import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type { BrowserContext } from '@playwright/test';

type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;

/** Restrict reuse to local webapp and API servers. */
export function isLocalUrl(url: string): boolean {
  const { protocol, hostname } = new URL(url);
  return (
    (protocol === 'http:' || protocol === 'https:') &&
    ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
  );
}

/** Bind the exact browser state to both servers without storing a second token. */
function sessionKey(state: string, apiBase: string, webappUrl: string): string {
  return createHash('sha256')
    .update(JSON.stringify([apiBase, webappUrl]))
    .update(state)
    .digest('hex');
}

/** Mark only a successful opt-in setup as reusable. Fresh runs replace the state. */
export async function markSessionReusable(
  path: string,
  apiBase: string,
  webappUrl: string,
): Promise<void> {
  const state = await readFile(path, 'utf8');
  await writeFile(`${path}.reuse`, sessionKey(state, apiBase, webappUrl));
}

/** Confirm the saved cookies still grant access to the same ready organization. */
export async function canReuseSession(
  path: string,
  apiBase: string,
  webappUrl: string,
): Promise<boolean> {
  try {
    const [state, key] = await Promise.all([
      readFile(path, 'utf8'),
      readFile(`${path}.reuse`, 'utf8'),
    ]);
    if (key !== sessionKey(state, apiBase, webappUrl)) return false;

    const { cookies }: StorageState = JSON.parse(state);
    const domain = new URL(webappUrl).hostname;
    const values = new Map<string, string>();
    for (const cookie of cookies) {
      if (
        cookie.domain === domain &&
        cookie.path === '/' &&
        (cookie.expires === -1 || cookie.expires > Date.now() / 1000)
      ) {
        values.set(cookie.name, cookie.value);
      }
    }
    const token = values.get('token');
    const organizationId = values.get('organization_id');
    const tenantId = values.get('tenant_id');
    if (
      !token ||
      !organizationId ||
      !tenantId ||
      !values.get('authenticated_user_id')
    ) {
      return false;
    }

    const response = await fetch(`${apiBase}/api/organization/current`, {
      headers: {
        authorization: `Bearer ${token}`,
        'organization-id': organizationId,
      },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const organization = await response.json();
    return (
      organization.organization_id === organizationId &&
      String(organization.id) === tenantId &&
      organization.is_ready === true &&
      organization.is_active !== false
    );
  } catch {
    // A missing file, invalid state or failed probe should fall back to onboarding.
    return false;
  }
}
