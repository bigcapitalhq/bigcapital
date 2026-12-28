import { CanActivate, Injectable } from '@nestjs/common';
import { EnterpriseLicenseService } from '@/modules/EnterpriseLicense/EnterpriseLicense.service';

/** Checks Enterprise access on connector requests that have no Bigcapital tenant session. */
@Injectable()
export class ConnectorLicenseGuard implements CanActivate {
  /**
   * Uses the installation's license status without resolving any workspace settings.
   */
  constructor(private readonly license: EnterpriseLicenseService) {}

  /**
   * Rechecks access at each step so an expired license cannot finish a pending approval.
   */
  canActivate(): boolean {
    return this.license.hasAccess();
  }
}
