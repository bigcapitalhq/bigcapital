import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { config } from '../../common/config';
import { ENV_FILE_PATHS } from '../../common/config/env';
import { CommandRunnerModule } from 'nest-commander';
import { SystemMigrateLatestCommand } from './commands/SystemMigrateLatest.command';
import { SystemMigrateRollbackCommand } from './commands/SystemMigrateRollback.command';
import { SystemMigrateMakeCommand } from './commands/SystemMigrateMake.command';
import { TenantsMigrateLatestCommand } from './commands/TenantsMigrateLatest.command';
import { TenantsMigrateRollbackCommand } from './commands/TenantsMigrateRollback.command';
import { TenantsMigrateMakeCommand } from './commands/TenantsMigrateMake.command';
import { TenantsListCommand } from './commands/TenantsList.command';
import { SystemSeedLatestCommand } from './commands/SystemSeedLatest.command';
import { TenantsSeedLatestCommand } from './commands/TenantsSeedLatest.command';
import { OpenApiExportCommand } from './commands/OpenApiExport.command';
import { AnalyticsBackfillCommand } from './commands/AnalyticsBackfill.command';
import { UsersTwoFactorDisableCommand } from './commands/UsersTwoFactorDisable.command';
import { UsersRevokeOrphanInvitesCommand } from './commands/UsersRevokeOrphanInvites.command';
import { StripeSyncPlansCommand } from './commands/StripeSyncPlans.command';
import { AnalyticsCoreModule } from '../Analytics/AnalyticsCore.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      envFilePath: ENV_FILE_PATHS,
      load: config,
      isGlobal: true,
    }),
    CommandRunnerModule,
    AnalyticsCoreModule,
  ],
  providers: [
    SystemMigrateLatestCommand,
    SystemMigrateRollbackCommand,
    SystemMigrateMakeCommand,
    TenantsMigrateLatestCommand,
    TenantsMigrateRollbackCommand,
    TenantsMigrateMakeCommand,
    TenantsListCommand,
    SystemSeedLatestCommand,
    TenantsSeedLatestCommand,
    OpenApiExportCommand,
    AnalyticsBackfillCommand,
    UsersTwoFactorDisableCommand,
    UsersRevokeOrphanInvitesCommand,
    StripeSyncPlansCommand,
  ],
})
export class CLIModule {}
