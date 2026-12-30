import { Inject, Injectable } from '@nestjs/common';
import type { Knex } from 'knex';
import { Account } from '@/modules/Accounts/models/Account.model';
import { BankRule } from '@/modules/BankRules/models/BankRule';
import { GetMatchedTransactions } from '@/modules/BankingMatching/queries/GetMatchedTransactions.service';
import {
  bankRulesMatchTransaction,
  getApplicableBankRules,
} from '@/modules/BankingTranasctionsRegonize/_utils';
import {
  CASHFLOW_TRANSACTION_TYPE,
  CASHFLOW_TRANSACTION_TYPE_META,
} from '@/modules/BankingTransactions/constants';
import { BankTransaction } from '@/modules/BankingTransactions/models/BankTransaction';
import { UncategorizedBankTransaction } from '@/modules/BankingTransactions/models/UncategorizedBankTransaction';
import { transformCashflowTransactionType } from '@/modules/BankingTransactions/utils';
import type { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

export interface EligibleBankCategory {
  status: 'eligible';
  merchant: string;
  transactionType: 'other_expense' | 'other_income';
  accounts: Array<{ id: number; name: string }>;
  history?: { accountId: number; count: number };
}

type CandidateResult =
  | EligibleBankCategory
  | { status: 'review_match' | 'unavailable' };
type MerchantFields = Pick<
  UncategorizedBankTransaction,
  'payee' | 'description' | 'amount'
>;

const HISTORY_WINDOW = 250;
const MINIMUM_DECISIONS = 3;

/** Removes sensitive tokens before punctuation can split them into ordinary words. */
function merchantLabel(text: string): string {
  const words = text.split(/\s+/u);
  const label: string[] = [];
  for (const word of words) {
    if (!/@|:\/\/|www\.|\.[a-z]{2,}(?:\b|\/)|^#/u.test(word)) {
      label.push(word);
    }
  }
  return label
    .join(' ')
    .replace(
      /\b(?:ref(?:erence)?|auth|txn|trx|id|order)\b(?:[\s:#-]+[\p{L}\p{N}-]+)?/gu,
      ' ',
    )
    .replace(/\b\d{1,4}[-/]\d{1,2}(?:[-/]\d{1,4})?\b/g, ' ')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(
      /\b(?:[a-z]*\d{4,}[a-z\d]*|pos|debit|credit|card|purchase|ach|payment|transaction|deposit|withdrawal|online|pending|unknown)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

/** Uses a specific payee when present, rejecting unsupported activity in either field. */
function merchantFor(row: MerchantFields): string | undefined {
  const payee = (row.payee || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '');
  const description = (row.description || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '');
  const text = payee + ' ' + description;
  if (
    /\b(?:transfers?|xfer|tfr|trf|wire|refunds?|refunded|reversal|chargeback|returned|owner|drawings?|contribution|distribution|loan|pay[ -]?outs?|settlement|split|atm|venmo|zelle|cash app)\b/.test(
      text,
    )
  )
    return;
  if (/\b(?:credit card|invoice|bill)\s+(?:payment|pmt)\b/.test(text)) return;
  const merchant = merchantLabel(payee) || merchantLabel(description);
  if (/^(?:stripe|paypal|adyen|square|shopify)$/.test(merchant)) return;
  if (row.amount > 0 && /\b(?:stripe|paypal|adyen|square|shopify)\b/.test(text))
    return;
  return /\p{L}/u.test(merchant) ? merchant : undefined;
}

@Injectable()
export class BankCategoryCandidates {
  /** Uses only models bound to the active workspace and the existing match sources. */
  constructor(
    @Inject(BankRule.name)
    private readonly rules: TenantModelProxy<typeof BankRule>,
    @Inject(Account.name)
    private readonly accounts: TenantModelProxy<typeof Account>,
    @Inject(UncategorizedBankTransaction.name)
    private readonly feed: TenantModelProxy<
      typeof UncategorizedBankTransaction
    >,
    @Inject(BankTransaction.name)
    private readonly cashflows: TenantModelProxy<typeof BankTransaction>,
    private readonly matching: GetMatchedTransactions,
  ) {}

  /** Resolves one loaded feed row to a safe account list or a reason to skip classification. */
  async evaluate(
    row: UncategorizedBankTransaction,
    trx?: Knex.Transaction,
  ): Promise<CandidateResult> {
    if (
      !Number.isFinite(row.amount) ||
      !row.amount ||
      !row.date ||
      !row.accountId ||
      row.pending ||
      row.excludedAt ||
      row.categorized ||
      row.categorizeRefId != null ||
      row.categorizeRefType != null ||
      row.recognizedTransactionId != null ||
      row.matchedBankTransactions?.length !== 0
    ) {
      return { status: 'unavailable' };
    }

    // Recognition runs asynchronously after imports, so check current rules too.
    const rules = await this.rules()
      .query(trx)
      .where(
        'applyIfTransactionType',
        row.amount > 0 ? 'deposit' : 'withdrawal',
      )
      .where(
        /** Includes both global and bank-specific rules. */
        (query) =>
          query
            .whereNull('applyIfAccountId')
            .orWhere('applyIfAccountId', row.accountId),
      )
      .withGraphFetched('conditions');
    if (
      bankRulesMatchTransaction(
        row,
        getApplicableBankRules(rules, row.accountId),
      )
    ) {
      return { status: 'unavailable' };
    }
    if (await this.matching.hasPerfectMatch(row, trx))
      return { status: 'review_match' };

    const merchant = merchantFor(row);
    if (!merchant) return { status: 'unavailable' };

    const type =
      row.amount > 0
        ? CASHFLOW_TRANSACTION_TYPE.OTHER_INCOME
        : CASHFLOW_TRANSACTION_TYPE.OTHER_EXPENSE;
    const accounts = await this.accounts()
      .query(trx)
      .select('id', 'name')
      .where('active', true)
      .whereNot('id', row.accountId)
      .whereIn('accountType', CASHFLOW_TRANSACTION_TYPE_META[type].creditType)
      .orderBy('id');
    if (!accounts.length) return { status: 'unavailable' };

    const history = await this.history(row, merchant, type, trx);
    if (
      history === 'conflict' ||
      (history &&
        !accounts.some(
          /** Checks that the historical category is still available. */
          (account) => account.id === history.accountId,
        ))
    )
      return { status: 'unavailable' };

    return {
      status: 'eligible',
      transactionType: row.amount > 0 ? 'other_income' : 'other_expense',
      merchant,
      accounts,
      ...(history && history.count >= MINIMUM_DECISIONS ? { history } : {}),
    };
  }

  /** Counts consistent earlier decisions, omitting undone postings and grouped cashflows. */
  private async history(
    row: UncategorizedBankTransaction,
    merchant: string,
    type: CASHFLOW_TRANSACTION_TYPE,
    trx?: Knex.Transaction,
  ): Promise<EligibleBankCategory['history'] | 'conflict'> {
    const prior = await this.feed()
      .query(trx)
      .select('payee', 'description', 'amount', 'categorizeRefId')
      .where({
        accountId: row.accountId,
        categorized: true,
        categorizeRefType: 'CashflowTransaction',
      })
      .modify('notExcluded')
      .modify('notPending')
      .whereNotNull('categorizeRefId')
      .where('date', '<', row.date)
      .where('amount', row.amount > 0 ? '>' : '<', 0)
      .orderBy('date', 'desc')
      .orderBy('id', 'desc')
      .limit(HISTORY_WINDOW);
    const ids = new Set<number>();
    for (const entry of prior) {
      if (merchantFor(entry) === merchant) ids.add(entry.categorizeRefId);
    }
    if (ids.size === 0) return;

    // Count every live source link, including any outside the history window.
    const model = this.cashflows();
    const postings = await model
      .query(trx)
      .select(
        'transactionType',
        'creditAccountId',
        model
          .relatedQuery('categorizedBankTransactions', trx)
          .count()
          .as('feedCount'),
      )
      .findByIds([...ids])
      .modify('published')
      .where('cashflowAccountId', row.accountId)
      .where('date', '<', row.date)
      .castTo<Array<BankTransaction & { feedCount: number }>>();
    let accountId: number | undefined;
    let count = 0;
    for (const posting of postings) {
      if (Number(posting.feedCount) !== 1) continue;
      if (
        transformCashflowTransactionType(posting.transactionType) !== type ||
        (count && posting.creditAccountId !== accountId)
      )
        return 'conflict';
      accountId = posting.creditAccountId;
      count++;
    }
    if (count) return { accountId, count };
  }
}
