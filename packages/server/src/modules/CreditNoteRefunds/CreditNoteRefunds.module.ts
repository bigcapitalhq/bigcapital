import { forwardRef, Module } from '@nestjs/common';
import { CreateRefundCreditNoteService } from './commands/CreateRefundCreditNote.service';
import { DeleteRefundCreditNoteService } from './commands/DeleteRefundCreditNote.service';
import { RefundCreditNoteService } from './commands/RefundCreditNote.service';
import { RefundSyncCreditNoteBalanceService } from './commands/RefundSyncCreditNoteBalance';
import { CreditNotesRefundsApplication } from './CreditNotesRefundsApplication.service';
import { CreditNoteRefundsController } from './CreditNoteRefunds.controller';
import { CreditNotesModule } from '../CreditNotes/CreditNotes.module';
import { GetCreditNoteRefundsService } from './queries/GetCreditNoteRefunds.service';
import { GetRefundCreditNoteTransaction } from './queries/GetRefundCreditNoteTransaction.service';
import { RefundCreditNoteGLEntries } from './commands/RefundCreditNoteGLEntries';
import { RefundCreditNoteGLEntriesSubscriber } from '../CreditNotes/subscribers/RefundCreditNoteGLEntriesSubscriber';
import { LedgerModule } from '../Ledger/Ledger.module';
import { AccountsModule } from '../Accounts/Accounts.module';

@Module({
  imports: [forwardRef(() => CreditNotesModule), LedgerModule, AccountsModule],
  providers: [
    CreateRefundCreditNoteService,
    DeleteRefundCreditNoteService,
    RefundCreditNoteService,
    RefundSyncCreditNoteBalanceService,
    CreditNotesRefundsApplication,
    GetCreditNoteRefundsService,
    GetRefundCreditNoteTransaction,
    RefundCreditNoteGLEntries,
    RefundCreditNoteGLEntriesSubscriber,
  ],
  exports: [
    RefundSyncCreditNoteBalanceService,
    CreateRefundCreditNoteService,
    DeleteRefundCreditNoteService,
  ],
  controllers: [CreditNoteRefundsController],
})
export class CreditNoteRefundsModule {}
