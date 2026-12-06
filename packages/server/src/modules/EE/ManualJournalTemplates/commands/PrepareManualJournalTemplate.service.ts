import { BadRequestException, Injectable } from '@nestjs/common';
import { CommandManualJournalValidators } from '@/modules/ManualJournals/commands/CommandManualJournalValidators.service';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import {
  JournalTemplateSide,
  type ManualJournalTemplateDto,
} from '../dtos/ManualJournalTemplate.dto';

@Injectable()
export class PrepareManualJournalTemplate {
  constructor(
    private readonly tenancyContext: TenancyContext,
    private readonly validator: CommandManualJournalValidators,
  ) {}

  async prepare(dto: ManualJournalTemplateDto) {
    const { entries, enterAmount } = dto;
    if (
      !entries.some((entry) => entry.side === JournalTemplateSide.Debit) ||
      !entries.some((entry) => entry.side === JournalTemplateSide.Credit)
    ) {
      throw new BadRequestException(
        'Add at least one debit and one credit line.',
      );
    }

    if (enterAmount) {
      if (entries.some((entry) => !entry.amount)) {
        throw new BadRequestException('Enter an amount on each template line.');
      }
      this.validator.valdiateCreditDebitTotalEquals({
        entries: entries.map(({ side, amount }) => ({ [side]: amount })),
      });
    }

    const tenant = await this.tenancyContext.getTenant(true);
    const { baseCurrency } = tenant.metadata;
    const currencyCode = dto.currencyCode ?? baseCurrency;

    await Promise.all([
      this.validator.validateAccountsExistance(dto),
      this.validator.validateJournalCurrencyWithAccountsCurrency(
        { entries, currencyCode },
        baseCurrency,
      ),
      this.validator.validateTaxRates(entries),
    ]);

    return {
      name: dto.name,
      description: dto.description,
      reference: dto.reference || null,
      basis: dto.basis ?? null,
      currencyCode,
      enterAmount,
      entries: entries.map(({ accountId, side, amount, note, taxRateId }) => ({
        accountId,
        side,
        note,
        taxRateId,
        ...(enterAmount && { amount }),
      })),
    };
  }
}
