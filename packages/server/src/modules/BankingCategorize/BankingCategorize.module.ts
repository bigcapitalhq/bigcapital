import { forwardRef, Module } from '@nestjs/common';
import { CreateUncategorizedTransactionService } from './commands/CreateUncategorizedTransaction.service';
import { CategorizeTransactionAsExpense } from './commands/CategorizeTransactionAsExpense';
import { BankingTransactionsModule } from '../BankingTransactions/BankingTransactions.module';
import { ExpensesModule } from '../Expenses/Expenses.module';
import { UncategorizedTransactionsImportable } from './commands/UncategorizedTransactionsImportable';
import { BankingCategorizeController } from './BankingCategorize.controller';
import { BankingCategorizeApplication } from './BankingCategorize.application';
import { CategorizeBankTransaction } from './commands/CategorizeBankTransaction';
import { UncategorizeBankTransactionService } from './commands/UncategorizeBankTransaction.service';
import { UncategorizeBankTransactionsBulk } from './commands/UncategorizeBankTransactionsBulk.service';
import { RegisterTenancyModel } from '../Tenancy/TenancyModels/Tenancy.module';
import { FeaturesModule } from '../Features/Features.module';
import { BankingMatchingModule } from '../BankingMatching/BankingMatching.module';
import { AiModelModule } from '../AiAssistant/providers/AiModel.module';
import { BankCategorizationSuggestion } from './models/BankCategorizationSuggestion';
import { BankCategorizationSuggestionsController } from './BankCategorizationSuggestions.controller';
import { BankCategorizationSuggestions } from './suggestions/BankCategorizationSuggestions.service';
import { BankCategoryCandidates } from './suggestions/BankCategoryCandidates';
import { BankCategoryClassifier } from './suggestions/BankCategoryClassifier';

@Module({
  imports: [
    RegisterTenancyModel(BankCategorizationSuggestion),
    FeaturesModule,
    BankingMatchingModule,
    AiModelModule,
    BankingTransactionsModule,
    ExpensesModule,
    forwardRef(() => BankingTransactionsModule),
  ],
  providers: [
    BankCategoryCandidates,
    BankCategoryClassifier,
    BankCategorizationSuggestions,
    CreateUncategorizedTransactionService,
    CategorizeTransactionAsExpense,
    UncategorizedTransactionsImportable,
    BankingCategorizeApplication,
    CategorizeBankTransaction,
    UncategorizeBankTransactionService,
    UncategorizeBankTransactionsBulk,
  ],
  exports: [
    CreateUncategorizedTransactionService,
    CategorizeTransactionAsExpense,
    BankingCategorizeApplication,
    CategorizeBankTransaction,
    UncategorizeBankTransactionService,
    UncategorizeBankTransactionsBulk,
  ],
  controllers: [
    BankingCategorizeController,
    BankCategorizationSuggestionsController,
  ],
})
export class BankingCategorizeModule {}
