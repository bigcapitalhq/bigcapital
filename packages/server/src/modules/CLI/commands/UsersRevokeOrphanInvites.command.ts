import { Command } from 'nest-commander';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Knex } from 'knex';
import { BaseCommand } from './BaseCommand';

/**
 * Revokes invite tokens that can no longer be redeemed because their tenant
 * user has been removed, and prunes invites that are already expired.
 *
 * Before the invite revocation fix, removing a pending invite deleted the
 * tenant user but failed to delete the system user/invite token. This command
 * cleans up those stale tokens in one pass. It is safe to run multiple times.
 */
@Injectable()
@Command({
  name: 'users:invites:revoke-orphans',
  description:
    'Revoke pending invite tokens whose tenant user no longer exists and prune expired invites.',
})
export class UsersRevokeOrphanInvitesCommand extends BaseCommand {
  constructor(configService: ConfigService) {
    super(configService);
  }

  async run(): Promise<void> {
    const systemKnex = this.initSystemKnex();

    try {
      const tenants = await this.getAllInitializedTenants(systemKnex);
      let revoked = 0;
      let failed = 0;

      for (const tenant of tenants) {
        try {
          const result = await this.revokeOrphanInvitesOfTenant(
            systemKnex,
            tenant,
          );
          revoked += result.revoked;

          if (result.missingTenantStorage) {
            this.log(
              `Tenant ${tenant.organizationId} has no users table; revoked ${result.revoked} un-redeemable invite(s).`,
            );
          }
        } catch (error) {
          failed++;
          this.log(
            `Failed to process tenant ${tenant.organizationId}: ${
              (error as Error).message
            }`,
          );
        }
      }
      // Expired invites are rejected by the `notExpired` modifier already;
      // pruning them keeps the table from accumulating dead tokens.
      const expired = await systemKnex('user_invites')
        .where(
          'created_at',
          '<',
          systemKnex.raw('DATE_SUB(NOW(), INTERVAL 24 HOUR)'),
        )
        .delete();

      await systemKnex.destroy();

      if (failed > 0) {
        this.exit(
          `Revoked ${revoked} orphan invite(s) and pruned ${expired} expired invite(s); ${failed} tenant(s) failed.`,
        );
      }
      this.success(
        `Revoked ${revoked} orphan invite(s) and pruned ${expired} expired invite(s).`,
      );
    } catch (error) {
      await systemKnex.destroy();
      this.exit(error);
    }
  }

  /**
   * Deletes the invites of the given tenant that do not match a pending tenant
   * user anymore.
   * @param {Knex} systemKnex - System database connection.
   * @param {object} tenant - Tenant row.
   * @returns {Promise<{ revoked: number; missingTenantStorage: boolean }>}
   */
  private async revokeOrphanInvitesOfTenant(
    systemKnex: Knex,
    tenant: { id: number; organizationId: string },
  ): Promise<{ revoked: number; missingTenantStorage: boolean }> {
    const tenantKnex = this.initTenantKnex(tenant.organizationId);

    try {
      const pendingTenantUsers = await tenantKnex('users')
        .whereNotNull('system_user_id')
        .whereNull('invite_accepted_at')
        .select('system_user_id');

      const pendingSystemUserIds = pendingTenantUsers.map(
        (user: any) => user.systemUserId,
      );
      const query = systemKnex('user_invites').where('tenant_id', tenant.id);

      // When the tenant has no pending users, every invite of that tenant is
      // orphaned and the tenant filter alone deletes them.
      if (pendingSystemUserIds.length > 0) {
        query.where((builder) =>
          builder
            .whereNull('user_id')
            .orWhereNotIn('user_id', pendingSystemUserIds),
        );
      }
      return { revoked: await query.delete(), missingTenantStorage: false };
    } catch (error) {
      // A tenant that was never fully built (or whose database is gone) has no
      // pending tenant users, so none of its invites can be redeemed.
      if (this.isMissingTenantStorageError(error)) {
        const revoked = await systemKnex('user_invites')
          .where('tenant_id', tenant.id)
          .delete();

        return { revoked, missingTenantStorage: true };
      }
      throw error;
    } finally {
      await tenantKnex.destroy();
    }
  }

  /**
   * Determines whether the tenant database or its users table is missing.
   * @param {unknown} error - Tenant database error.
   * @returns {boolean}
   */
  private isMissingTenantStorageError(error: unknown): boolean {
    const code = (error as { code?: string })?.code;

    return code === 'ER_NO_SUCH_TABLE' || code === 'ER_BAD_DB_ERROR';
  }
}
