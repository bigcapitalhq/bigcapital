import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { isCloudDeployment } from '@/utils/deployment';
import { EnterpriseLicenseService } from './EnterpriseLicense.service';

@Injectable()
export class EnterpriseLicenseRefreshService implements OnApplicationBootstrap {
  private readonly logger = new Logger(EnterpriseLicenseRefreshService.name);
  private refreshing = false;

  constructor(private readonly licenses: EnterpriseLicenseService) {}

  /**
   * Populates this process's initially empty license state before serving requests.
   */
  async onApplicationBootstrap(): Promise<void> {
    await this.refresh();
  }

  /**
   * Checks the installation once per process, regardless of organization count.
   */
  @Cron(CronExpression.EVERY_HOUR, { timeZone: 'UTC' })
  async refresh(): Promise<void> {
    if (isCloudDeployment() || this.refreshing) return;
    this.refreshing = true;
    try {
      await this.licenses.revalidate();
    } catch {
      this.logger.warn(
        'Unable to verify the server Enterprise license. Retrying next hour.',
      );
    } finally {
      this.refreshing = false;
    }
  }
}
