import { Module } from '@nestjs/common';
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
import { BankingTransactionsExcludeModule } from '../BankingTransactionsExclude/BankingTransactionsExclude.module';
import { TransactionsLockingModule } from '../TransactionsLocking/TransactionsLocking.module';
import { BankUpdateController } from './BankUpdate.controller';
import { ResolveBankUpdateService } from './commands/ResolveBankUpdate.service';
import { ReviewBankUpdateService } from './queries/ReviewBankUpdate.service';

@Module({
  imports: [
    BankingTransactionsExcludeModule,
    TransactionsLockingModule,
    BankingTransactionsModule,
    ExpensesModule,
  ],
  providers: [
    ReviewBankUpdateService,
    ResolveBankUpdateService,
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
  controllers: [BankingCategorizeController, BankUpdateController],
})
export class BankingCategorizeModule {}
