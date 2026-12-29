import { Module } from '@nestjs/common';
import { InjectSystemModel } from '../System/SystemModels/SystemModels.module';
import { EnterpriseLicenseController } from './EnterpriseLicense.controller';
import { EnterpriseLicenseService } from './EnterpriseLicense.service';
import { EnterpriseLicenseClient } from './EnterpriseLicenseClient';
import { EnterpriseLicenseKeyStore } from './EnterpriseLicenseKeyStore';
import { EnterpriseLicenseRefreshService } from './EnterpriseLicenseRefresh.service';
import { EnterpriseLicenseStatus } from './EnterpriseLicenseStatus';
import { EnterpriseLicense } from './models/EnterpriseLicense.model';

@Module({
  controllers: [EnterpriseLicenseController],
  providers: [
    InjectSystemModel(EnterpriseLicense),
    EnterpriseLicenseKeyStore,
    EnterpriseLicenseClient,
    EnterpriseLicenseStatus,
    EnterpriseLicenseRefreshService,
    EnterpriseLicenseService,
  ],
  exports: [EnterpriseLicenseService],
})
export class EnterpriseLicenseModule {}
