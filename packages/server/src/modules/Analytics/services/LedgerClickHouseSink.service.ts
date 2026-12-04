import { Injectable } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Knex } from 'knex';
import { ClsService } from 'nestjs-cls';
import {
  ILedgerDelta,
  ILedgerAnalyticsSyncJobPayload,
  LedgerAnalyticsSyncQueue,
} from '../Analytics.constants';
import { ILedger } from '../../Ledger/types/Ledger.types';
import { LedgerAnalyticsDirtySet } from './LedgerAnalyticsDirtySet.service';
import { ClickHouseSchemaService } from './ClickHouseSchema.service';
import { AccountingBasis } from '@/common/types/AccountingBasis';
import { runAfterCommit } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';

@Injectable()
export class LedgerClickHouseSink {
  constructor(
    @InjectQueue(LedgerAnalyticsSyncQueue)
    private readonly syncQueue: Queue,
    private readonly dirtySet: LedgerAnalyticsDirtySet,
    private readonly cls: ClsService,
    private readonly schemaService: ClickHouseSchemaService,
  ) {}

  /**
   * Queues the ledger deltas of a committed ledger to the analytics store.
   * @param {ILedger} ledger
   * @param {Knex.Transaction} trx - Queues the deltas once the transaction commits.
   */
  public onLedgerCommitted(ledger: ILedger, trx?: Knex.Transaction): void {
    if (!this.schemaService.isEnabled()) return;

    const organizationId = this.cls.get<string>('organizationId');
    if (!organizationId) return;

    const deltas: ILedgerDelta[] = ledger
      .getEntries()
      .filter(
        (entry) =>
          Boolean(entry.credit || entry.debit) &&
          entry.accountId &&
          // The cash basis entries are excluded from the analytics
          // store which is accrual based.
          entry.basis !== AccountingBasis.Cash,
      )
      .map((entry) => ({
        accountId: entry.accountId,
        credit: entry.credit,
        debit: entry.debit,
      }));

    this.enqueue(
      {
        organizationId,
        deltas,
        accountIds: this.uniqAccountIds(deltas),
      },
      trx,
    );
  }

  /**
   * Queues the negated deltas of the deleted ledger entries to
   * the analytics store.
   * @param {Array<{accountId: number, credit: number, debit: number, basis?: AccountingBasis | null}>} deletedEntries - The deleted rows as they were read from the tenant database.
   */
  public onLedgerDeleted(
    deletedEntries: Array<{
      accountId: number;
      credit: number;
      debit: number;
      basis?: AccountingBasis | null;
    }>,
    trx?: Knex.Transaction,
  ): void {
    if (!this.schemaService.isEnabled()) return;

    const organizationId = this.cls.get<string>('organizationId');
    if (!organizationId) return;

    const deltas: ILedgerDelta[] = deletedEntries
      .filter(
        (entry) =>
          Boolean(entry.credit || entry.debit) &&
          entry.accountId &&
          // The cash basis entries are excluded from the analytics
          // store which is accrual based.
          entry.basis !== AccountingBasis.Cash,
      )
      .map((entry) => ({
        accountId: entry.accountId,
        credit: entry.credit ? -entry.credit : 0,
        debit: entry.debit ? -entry.debit : 0,
      }));

    this.enqueue(
      {
        organizationId,
        deltas,
        accountIds: this.uniqAccountIds(deltas),
      },
      trx,
    );
  }

  /**
   * Enqueues the sync job, marking the organization as dirty on failure
   * so the reconcile job will rebuild its data later.
   * @param {ILedgerAnalyticsSyncJobPayload} payload
   */
  private enqueue(
    payload: ILedgerAnalyticsSyncJobPayload,
    trx?: Knex.Transaction,
  ): void {
    if (payload.deltas.length === 0) return;

    runAfterCommit(trx, () => {
      this.syncQueue
        .add('sync-ledger', payload, {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: true,
        })
        .catch(() => {
          // Mark the organization as dirty to reconcile it later.
          this.dirtySet.mark(payload.organizationId);
        });
    });
  }

  /**
   * Retrieves unique account ids of the given deltas.
   * @param {ILedgerDelta[]} deltas
   * @returns {number[]}
   */
  private uniqAccountIds(deltas: ILedgerDelta[]): number[] {
    return Array.from(new Set(deltas.map((d) => d.accountId)));
  }
}
