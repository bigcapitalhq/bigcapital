import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

// The temporary validator accepts only this development key.
const MOCK_LICENSE_KEY = 'BIGCAPITAL-ENTERPRISE-TEST';

@Injectable()
export class EnterpriseLicenseClient {
  constructor(private readonly config: ConfigService) {}

  /** Uses the same validation endpoint for activation and background checks. */
  async validate(licenseKey: string): Promise<boolean> {
    const url = this.config.get<string>('app.licenseServerUrl');
    // Keep the mock validator until a licensing server is configured.
    if (!url) return licenseKey === MOCK_LICENSE_KEY;

    try {
      const response = await fetch(url, {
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
