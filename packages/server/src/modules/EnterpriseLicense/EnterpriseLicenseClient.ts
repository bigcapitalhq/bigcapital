import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { LICENSE_VALIDATION_URL } from './EnterpriseLicense.constants';

// The temporary validator accepts only this development key.
const MOCK_LICENSE_KEY = 'BIGCAPITAL-ENTERPRISE-TEST';

@Injectable()
export class EnterpriseLicenseClient {
  /** Uses the same validation endpoint for activation and background checks. */
  async validate(licenseKey: string): Promise<boolean> {
    // The mock never sends keys to an operator-supplied endpoint.
    if (!LICENSE_VALIDATION_URL) return licenseKey === MOCK_LICENSE_KEY;

    try {
      const response = await fetch(LICENSE_VALIDATION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: licenseKey }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const result = await response.json();
        if (typeof result?.valid === 'boolean') return result.valid;
      }
    } catch {
      // Network and parsing errors are inconclusive. Never log the request body.
    }
    throw new ServiceUnavailableException('License validation is unavailable.');
  }
}
