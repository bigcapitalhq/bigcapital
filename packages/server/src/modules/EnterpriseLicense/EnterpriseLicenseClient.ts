import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { LICENSE_VALIDATION_URL } from './EnterpriseLicense.constants';

interface LicenseValidationResponse {
  valid: boolean;
  features: string[];
}

@Injectable()
export class EnterpriseLicenseClient {
  /**
   * Checks the key with Bigcapital Licensing for activation and background refreshes.
   */
  async validate(licenseKey: string): Promise<boolean> {
    try {
      const response = await fetch(LICENSE_VALIDATION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ licenseKey }),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      if (response.ok) {
        const result: LicenseValidationResponse = await response.json();
        // Only validity comes from Licensing. Bigcapital manages feature access locally.
        if (typeof result?.valid === 'boolean') return result.valid;
      }
    } catch {
      // Network and parsing errors are inconclusive. Never log the request body.
    }
    throw new ServiceUnavailableException('License validation is unavailable.');
  }
}
