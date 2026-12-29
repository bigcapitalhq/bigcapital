import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Transaction } from 'objection';
import subscriptionConfig from '@/common/config/subscription';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import { SYSTEM_DATABASE_SCHEMA } from '@/modules/Tenancy/TenancyDB/TenancyDB.constants';
import { isCloudDeployment } from '@/utils/deployment';
import { TenantTransactionUsage } from '../models/TenantTransactionUsage';
import { TenantTransactionUsageRecord } from '../models/TenantTransactionUsageRecord';
import { ERRORS } from '../types';
import { SubscriptionAccessService } from './SubscriptionAccess.service';

type PendingUsage = Map<string, 'document' | 'feed' | 'delete'>;

interface UsageContext {
  tenantId: number;
  systemTrx?: Transaction;
}

/**
 * Require an active tenant transaction before accounting for a Cloud event.
 */
function requireTransaction(
  trx: Transaction | undefined,
): asserts trx is Transaction {
  if (!trx)
    throw new Error('Free transaction usage requires a tenant transaction.');
}

/**
 * Identifies a document across edits, including changes that rewrite its ledger entries.
 */
function usageKey(type: string, referenceId: number | string): string {
  const id = Number(referenceId);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Missing transaction ID for ${type}.`);
  }
  return `${type}:${id}`;
}

@Injectable()
export class FreeTransactionUsageService {
  private readonly batches = new WeakMap<Transaction, PendingUsage>();
  private readonly writes = new WeakMap<
    Transaction,
    Promise<UsageContext | undefined>
  >();
  private readonly logger = new Logger(FreeTransactionUsageService.name);

  /**
   * Keeps usage alongside the organization's subscription in the system database.
   */
  constructor(
    private readonly tenancy: TenancyContext,
    private readonly access: SubscriptionAccessService,
    @Inject(TenantTransactionUsage.name)
    private readonly usageModel: typeof TenantTransactionUsage,
    @Inject(TenantTransactionUsageRecord.name)
    private readonly recordModel: typeof TenantTransactionUsageRecord,
    @Inject(subscriptionConfig.KEY)
    private readonly config: ConfigType<typeof subscriptionConfig>,
  ) {}

  /**
   * Reports zero until the first metered action, regardless of the organization's history.
   */
  public async getUsage(tenantId: number) {
    const total = await this.usageModel.transaction(
      /**
       * Wait for a separate billing connection to finish a concurrent tenant save.
       */
      async (trx) =>
        this.usageModel.query(trx).findById(tenantId).forShare().select('used'),
    );
    const limit = this.config.freeTransactionsLimit;
    return { used: Math.min(total?.used ?? 0, limit), limit };
  }

  /**
   * Starts collecting related documents for an import, match or categorization.
   */
  public beginBatch(trx: Transaction | undefined): void {
    if (!isCloudDeployment()) return;
    requireTransaction(trx);
    this.batches.set(trx, new Map());
  }

  /**
   * Checks a complete group once its domain operation has finished.
   */
  public async finishBatch(trx: Transaction, preview = false): Promise<void> {
    const pending = this.batches.get(trx);
    this.batches.delete(trx);
    if (!preview && pending?.size) await this.save(trx, pending);
  }

  /**
   * Records each new document in the transaction that created it.
   */
  public async track(
    trx: Transaction | undefined,
    type: string,
    id: number | string,
  ): Promise<void> {
    if (!isCloudDeployment()) return;
    await this.record(trx, usageKey(type, id), 'document');
  }

  /**
   * Releases only the units originally charged to a deleted document or reversed feed row.
   */
  public async trackDelete(
    trx: Transaction | undefined,
    type: string,
    id: number | string,
  ): Promise<void> {
    if (!isCloudDeployment()) return;
    await this.record(trx, usageKey(type, id), 'delete');
  }

  /**
   * Checks subscription access without charging for an edit.
   */
  public async trackEdit(trx: Transaction | undefined): Promise<void> {
    if (!isCloudDeployment()) return;
    requireTransaction(trx);
    await this.getContext(trx);
  }

  /**
   * Counts feed rows only when a user categorizes or matches them.
   */
  public async trackBankFeeds(
    trx: Transaction | undefined,
    ids: number[],
  ): Promise<void> {
    if (!isCloudDeployment()) return;
    requireTransaction(trx);
    const pending: PendingUsage = this.batches.get(trx) ?? new Map();
    this.batches.delete(trx);
    if (!ids.length) return;
    for (const id of ids) pending.set(usageKey('BankFeed', id), 'feed');
    await this.save(trx, pending);
  }

  /**
   * Collects nested events during a batch and applies standalone events immediately.
   */
  private async record(
    trx: Transaction | undefined,
    key: string,
    action: 'document' | 'delete',
  ): Promise<void> {
    requireTransaction(trx);
    const pending = this.batches.get(trx);
    if (pending) {
      // The last event for each reference determines whether it still exists at commit.
      pending.set(key, action);
      return;
    }
    await this.save(trx, new Map([[key, action]]));
  }

  /**
   * Shares one subscription check and optional system connection across related events.
   */
  private getContext(trx: Transaction): Promise<UsageContext | undefined> {
    const current = this.writes.get(trx);
    if (current) return current;
    const context = this.resolveAccess();
    this.writes.set(trx, context);
    return context;
  }

  /**
   * Rejects lapsed subscriptions and bypasses metering for paid organizations.
   */
  private async resolveAccess(): Promise<UsageContext | undefined> {
    const { id: tenantId } = await this.tenancy.getTenant();
    if (await this.access.requiresTransactionLimit(tenantId))
      return { tenantId };
  }

  /**
   * Serializes concurrent listeners sharing a transaction, since they hold the same row lock.
   */
  private async save(trx: Transaction, pending: PendingUsage): Promise<void> {
    const write = this.getContext(trx).then(
      /**
       * Wait for earlier writes before checking the updated total.
       */
      async (context) => {
        if (context) await this.saveUsage(trx, context, pending);
        return context;
      },
    );
    this.writes.set(trx, write);
    await write;
  }

  /**
   * Uses the tenant transaction for system models when both databases share a MariaDB connection.
   */
  private async saveUsage(
    trx: Transaction,
    context: UsageContext,
    pending: PendingUsage,
  ): Promise<void> {
    const { tenantId } = context;
    const tenant = trx.client.config.connection;
    const system = this.usageModel.knex().client.config.connection;
    if (
      tenant.host === system.host &&
      Number(tenant.port) === Number(system.port) &&
      tenant.user === system.user
    ) {
      return this.applyUsage(trx, tenantId, pending, SYSTEM_DATABASE_SCHEMA);
    }

    if (!context.systemTrx) {
      context.systemTrx = await this.usageModel.startTransaction();
      void this.finishSystemTransaction(trx, context.systemTrx).catch(
        /**
         * Report a separate billing database failure after the tenant transaction ended.
         */
        (error) =>
          this.logger.error(
            `Failed to finalize usage for tenant ${tenantId}`,
            error,
          ),
      );
    }
    await this.applyUsage(context.systemTrx, tenantId, pending);
  }

  /**
   * Holds a separate system lock until Knex confirms whether the tenant changes persisted.
   */
  private async finishSystemTransaction(
    trx: Transaction,
    systemTrx: Transaction,
  ): Promise<void> {
    // Knex also resolves executionPromise on rollback without an error (e.g. delete previews).
    let committed = false;
    /**
     * Observe the tenant driver's commit request without replacing any transaction methods.
     */
    function observe({ sql }: { sql: string }): void {
      if (/^COMMIT\b/i.test(sql)) committed = true;
    }
    trx.on('query', observe);
    try {
      await trx.executionPromise;
    } catch {
      committed = false;
    } finally {
      trx.removeListener('query', observe);
    }
    if (committed) {
      await systemTrx.commit();
      await systemTrx.executionPromise;
    } else {
      // A failed tenant save rolls back the system writes.
      await systemTrx.rollback();
    }
  }

  /**
   * Applies additions and deletions together against the locked organization total.
   */
  private async applyUsage(
    trx: Transaction,
    tenantId: number,
    pending: PendingUsage,
    schema?: string,
  ): Promise<void> {
    const totals = this.usageModel.query(trx);
    const records = this.recordModel.query(trx);
    if (schema) {
      totals.withSchema(schema);
      records.withSchema(schema);
    }

    const actions = new Set(pending.values());
    // Serialize all free postings for this organization, including simultaneous first writes.
    if (actions.has('document') || actions.has('feed')) {
      await totals
        .clone()
        .insert({ tenantId })
        .onConflict('tenantId')
        .merge(['tenantId']);
    }
    const total = await totals
      .clone()
      .findById(tenantId)
      .forUpdate()
      .select('used');
    if (!total) return; // Deleting a historical transaction before any usage.

    const previous = await records
      .clone()
      .where({ tenantId })
      .whereIn('usageKey', [...pending.keys()])
      .forUpdate()
      .select('usageKey', 'units');

    const removed: string[] = [];
    let released = 0;
    for (const { usageKey, units } of previous) {
      if (pending.get(usageKey) === 'delete') {
        removed.push(usageKey);
        released += units;
      }
      pending.delete(usageKey);
    }

    // A bank match or categorization can create payments or a cashflow in its own unit of work.
    // Remember those references for future edits without charging twice for the same activity.
    const additions = [];
    let requested = 0;
    for (const [usageKey, action] of pending) {
      if (action === 'delete') continue;
      const units = actions.has('feed') && action === 'document' ? 0 : 1;
      additions.push({ tenantId, usageKey, units });
      requested += units;
    }
    const { used } = total;
    const next = Math.max(0, used - released) + requested;
    const limit = this.config.freeTransactionsLimit;
    if (requested && next > limit) {
      const message = 'This action exceeds the free transaction allowance.';
      throw new BadRequestException({
        statusCode: 400,
        message,
        errors: [
          {
            type: ERRORS.TRANSACTION_LIMIT_REACHED,
            message,
            payload: { used: Math.min(used, limit), limit, requested },
          },
        ],
      });
    }

    if (removed.length) {
      await records
        .clone()
        .where({ tenantId })
        .whereIn('usageKey', removed)
        .delete();
    }
    // Objection inserts one model at a time on MariaDB.
    for (const addition of additions) {
      await records.clone().insert(addition);
    }
    if (next !== used) {
      await totals.where({ tenantId }).patch({ used: next });
    }
  }
}
