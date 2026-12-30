import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ClsService } from 'nestjs-cls';
import type { Knex } from 'knex';
import { Features } from '@/common/types/Features';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { FeaturesManager } from '@/modules/Features/FeaturesManager';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { IsolationLevel } from '@/modules/Tenancy/TenancyDB/TransactionsHooks';
import { UnitOfWork } from '@/modules/Tenancy/TenancyDB/UnitOfWork.service';
import type { BankCategorizationSuggestionResponseDto } from '../dtos/BankCategorizationSuggestion.dto';
import type { CategorizeBankTransactionDto } from '../dtos/CategorizeBankTransaction.dto';
import { BankCategorizationSuggestion } from '../models/BankCategorizationSuggestion';
import {
  BankCategoryCandidates,
  type EligibleBankCategory,
} from './BankCategoryCandidates';
import { BankCategoryClassifier } from './BankCategoryClassifier';

/** Fingerprints the source and available choices without storing bank text in the review log. */
function inputVersion(
  row: UncategorizedBankTransaction,
  options: EligibleBankCategory,
): string {
  const snapshot = [
    row.accountId,
    row.date,
    row.amount,
    row.currencyCode,
    row.payee,
    row.description,
    row.referenceNo,
    options.transactionType,
    options.merchant,
    options.history,
    options.accounts.map(
      /** Compare only the stable identifiers and labels offered to the classifier. */
      ({ id, name }) => [id, name],
    ),
  ];
  return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
}

/** Returns only the fields needed by the categorization form. */
function present(
  suggestion: BankCategorizationSuggestion,
): BankCategorizationSuggestionResponseDto {
  if (suggestion.outcome === 'dismissed') return { status: 'dismissed' };
  return {
    status: 'suggested',
    suggestionId: suggestion.id,
    source: suggestion.source,
    transactionType: suggestion.transactionType,
    creditAccountId: suggestion.creditAccountId,
    historyCount: suggestion.historyCount ?? undefined,
  };
}

/** Distinguishes outdated reviews from ordinary form validation errors. */
function staleSuggestion(): ConflictException {
  return new ConflictException(
    'This suggestion has changed. Review the transaction again.',
  );
}

@Injectable()
export class BankCategorizationSuggestions {
  /** Uses tenant-bound feed and suggestion models for every lookup and update. */
  constructor(
    private readonly candidates: BankCategoryCandidates,
    private readonly classifier: BankCategoryClassifier,
    private readonly features: FeaturesManager,
    private readonly uow: UnitOfWork,
    private readonly cls: ClsService,
    @Inject(UncategorizedBankTransaction.name)
    private readonly feed: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
    @Inject(BankCategorizationSuggestion.name)
    private readonly suggestions: TenantModelProxy<
      typeof BankCategorizationSuggestion
    >,
  ) {}

  /** Reuses the latest proposal or dismissal only while its inputs still match. */
  private async current(
    feedId: number,
    version: string,
    trx?: Knex.Transaction,
  ) {
    const query = this.suggestions()
      .query(trx)
      .where({ feedId })
      .orderBy('id', 'desc')
      .first();
    if (trx) query.forUpdate();
    const latest = await query;
    if (
      latest?.inputVersion === version &&
      (latest.outcome === 'pending' || latest.outcome === 'dismissed')
    ) {
      return latest;
    }
  }

  /** Tries confirmed history before asking the model and never holds locks during inference. */
  async suggest(
    feedId: number,
  ): Promise<BankCategorizationSuggestionResponseDto> {
    const row = await this.feed()
      .query()
      .findById(feedId)
      .withGraphFetched('matchedBankTransactions')
      .throwIfNotFound();
    const options = await this.candidates.evaluate(row);
    if (options.status !== 'eligible') return { status: options.status };

    const version = inputVersion(row, options);
    const existing = await this.current(feedId, version);
    if (existing) return present(existing);

    const prediction = options.history
      ? null
      : await this.classifier.classify({
          merchant: options.merchant,
          transactionType: options.transactionType,
          accounts: options.accounts,
        });
    const accountId = options.history?.accountId ?? prediction?.accountId;
    if (
      !accountId ||
      !options.accounts.some(
        /** Reject choices outside this organization's eligible accounts. */
        (account) => account.id === accountId,
      )
    )
      return { status: 'unavailable' };

    return this.uow.withTransaction<BankCategorizationSuggestionResponseDto>(
      /** Serialize competing proposals and discard a result if the feed changed in flight. */
      async (trx) => {
        const locked = await this.feed()
          .query(trx)
          .findById(feedId)
          .withGraphFetched('matchedBankTransactions')
          .forUpdate()
          .throwIfNotFound();
        const verified = await this.candidates.evaluate(locked, trx);
        if (verified.status !== 'eligible') return { status: verified.status };
        if (inputVersion(locked, verified) !== version)
          return { status: 'unavailable' };
        const concurrent = await this.current(feedId, version, trx);
        if (concurrent) return present(concurrent);

        const saved = await this.suggestions()
          .query(trx)
          .insert({
            feedId,
            inputVersion: version,
            source: options.history ? 'history' : 'ai',
            creditAccountId: accountId,
            transactionType: options.transactionType,
            historyCount: options.history?.count ?? null,
            model: prediction?.model ?? null,
            outcome: 'pending',
          });
        return present(saved);
      },
      undefined,
      IsolationLevel.READ_COMMITTED,
    );
  }

  /** Prevents a dismissed proposal from superseding a concurrent posting. */
  async dismiss(id: number): Promise<void> {
    const updated = await this.suggestions()
      .query()
      .where({ id, outcome: 'pending' })
      .patch({ outcome: 'dismissed', reviewedBy: this.cls.get('userId') });
    if (!updated) throw staleSuggestion();
  }

  /** Rechecks the locked feed row and claims its proposal in the posting transaction. */
  async review(
    rows: UncategorizedBankTransaction[],
    dto: CategorizeBankTransactionDto,
    trx: Knex.Transaction,
  ): Promise<void> {
    if (
      rows.length !== 1 ||
      !(await this.features.accessible(
        Features.BankCategorizationSuggestions,
        trx,
      ))
    ) {
      throw staleSuggestion();
    }
    const [row] = rows;
    const options = await this.candidates.evaluate(row, trx);
    if (
      options.status !== 'eligible' ||
      dto.transactionType !== options.transactionType ||
      !options.accounts.some(
        /** Only permit edits to another active account of the same category. */
        (account) => account.id === dto.creditAccountId,
      )
    )
      throw staleSuggestion();

    const current = await this.current(row.id, inputVersion(row, options), trx);
    if (
      !current ||
      current.id !== dto.suggestionId ||
      current.outcome !== 'pending'
    ) {
      throw staleSuggestion();
    }

    // A failed cashflow, validation or ledger write rolls this review back with the posting.
    await this.suggestions()
      .query(trx)
      .findById(current.id)
      .patch({
        outcome:
          current.creditAccountId === dto.creditAccountId
            ? 'accepted'
            : 'edited',
        reviewedBy: this.cls.get('userId'),
        finalAccountId: dto.creditAccountId,
      });
  }
}
