import { Knex } from 'knex';
import { CreditNoteAccrualGL } from './CreditNoteAccrualGL';
import { Inject, Injectable } from '@nestjs/common';
import { LedgerStorageService } from '@/modules/Ledger/LedgerStorage.service';
import { CreditNote } from '../models/CreditNote';
import { AccountRepository } from '@/modules/Accounts/repositories/Account.repository';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';

@Injectable()
export class CreditNoteGLEntries {
  constructor(
    private readonly ledgerStorage: LedgerStorageService,
    private readonly accountRepository: AccountRepository,

    @Inject(CreditNote.name)
    private readonly creditNoteModel: TenantModelProxy<typeof CreditNote>,
  ) {}

  /**
   * Reverts the credit note associated GL entries.
   * @param {number} creditNoteId - Credit note id.
   * @param {Knex.Transaction} trx
   */
  public revertVendorCreditGLEntries = async (
    creditNoteId: number,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    await this.ledgerStorage.deleteByReference(creditNoteId, 'CreditNote', trx);
  };

  /**
   * Writes vendor credit associated GL entries.
   * @param {number} creditNoteId - Credit note id.
   * @param {Knex.Transaction} trx - Knex transactions.
   */
  public createVendorCreditGLEntries = async (
    creditNoteId: number,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    // Retrieve the credit note with associated entries and items.
    const creditNoteWithItems = await this.creditNoteModel()
      .query(trx)
      .findById(creditNoteId)
      .withGraphFetched('entries.item');

    // Retreive the the `accounts receivable` account based on the given currency.
    const ARAccount =
      await this.accountRepository.findOrCreateAccountReceivable(
        creditNoteWithItems.currencyCode,
        {},
        trx,
      );
    const discountAccount =
      await this.accountRepository.findOrCreateDiscountAccount({}, trx);

    const adjustmentAccount =
      await this.accountRepository.findOrCreateOtherChargesAccount({}, trx);

    const ledger = new CreditNoteAccrualGL(creditNoteWithItems)
      .setARAccountId(ARAccount.id)
      .setDiscountAccountId(discountAccount.id)
      .setAdjustmentAccountId(adjustmentAccount.id);
    if (
      creditNoteWithItems.entries.some(
        /**
         * Only taxable credits need a tax payable account.
         */
        (entry) => entry.taxRate > 0,
      )
    ) {
      const tax = await this.accountRepository.findOrCreateTaxPayable({}, trx);
      ledger.setTaxPayableAccountId(tax.id);
    }

    // Saves the credit note GL entries.
    await this.ledgerStorage.commit(ledger.getCreditNoteLedger(), trx);
  };

  /**
   * Edits vendor credit associated GL entries.
   * @param {number} creditNoteId - Credit note id.
   * @param {Knex.Transaction} trx
   */
  public editVendorCreditGLEntries = async (
    creditNoteId: number,
    trx?: Knex.Transaction,
  ): Promise<void> => {
    // Reverts vendor credit GL entries.
    await this.revertVendorCreditGLEntries(creditNoteId, trx);

    // Creates vendor credit Gl entries.
    await this.createVendorCreditGLEntries(creditNoteId, trx);
  };
}
