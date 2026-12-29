// Preload only in the Playwright API process. Browser request mocks cannot
// intercept the server's activation, startup, or scheduled validation calls.
const {
  LICENSE_VALIDATION_URL,
} = require("../packages/server/dist/modules/EnterpriseLicense/EnterpriseLicense.constants");
const originalFetch = globalThis.fetch;

/**
 * Simulates Bigcapital Licensing for the test installation and forwards other requests.
 */
globalThis.fetch = async function fetchWithLicensingFixture(url, init) {
  if (url !== LICENSE_VALIDATION_URL) return originalFetch(url, init);

  const { licenseKey } = JSON.parse(init.body);
  if (init.method !== "POST" || typeof licenseKey !== "string") {
    return new Response(null, { status: 400 });
  }
  const valid = licenseKey === "BIGCAPITAL-ENTERPRISE-TEST";
  return Response.json({ valid, features: valid ? ["workspaces"] : [] });
};
