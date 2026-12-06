import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CommandManualJournalValidators } from '@/modules/ManualJournals/commands/CommandManualJournalValidators.service';
import { TenantModelProxy } from '@/modules/System/models/TenantBaseModel';
import { TenancyContext } from '@/modules/Tenancy/TenancyContext.service';
import {
  JournalTemplateSide,
  ManualJournalTemplateDto,
  ManualJournalTemplateEntryDto,
  ManualJournalTemplateResponseDto,
  ManualJournalTemplateSummaryDto,
} from './dtos/ManualJournalTemplate.dto';
import { ManualJournalTemplate } from './models/ManualJournalTemplate';

function templateEntries({
  entries,
  enterAmount,
}: Pick<
  ManualJournalTemplateDto,
  'entries' | 'enterAmount'
>): ManualJournalTemplateEntryDto[] {
  return entries.map(({ accountId, side, amount, note, taxRateId }) => ({
    accountId,
    side,
    note,
    taxRateId,
    ...(enterAmount && { amount }),
  }));
}

@Injectable()
export class ManualJournalTemplatesService {
  constructor(
    @Inject(ManualJournalTemplate.name)
    private readonly templateModel: TenantModelProxy<
      typeof ManualJournalTemplate
    >,
    private readonly tenancyContext: TenancyContext,
    private readonly validator: CommandManualJournalValidators,
  ) {}

  async list(): Promise<ManualJournalTemplateSummaryDto[]> {
    return this.templateModel()
      .query()
      .select('id', 'name', 'basis', 'currencyCode', 'enterAmount')
      .orderBy(['name', 'id']);
  }

  async get(id: number): Promise<ManualJournalTemplateResponseDto> {
    const template = await this.templateModel()
      .query()
      .findById(id)
      .throwIfNotFound();
    return { ...template, entries: templateEntries(template) };
  }

  async create(
    dto: ManualJournalTemplateDto,
  ): Promise<ManualJournalTemplateResponseDto> {
    const template = await this.prepareTemplate(dto);
    return this.templateModel().query().insert(template);
  }

  async update(id: number, dto: ManualJournalTemplateDto): Promise<void> {
    const template = await this.prepareTemplate(dto);
    await this.templateModel()
      .query()
      .findById(id)
      .patch(template)
      .throwIfNotFound();
  }

  async delete(id: number): Promise<void> {
    const deleted = await this.templateModel().query().deleteById(id);
    if (!deleted) {
      throw new NotFoundException('Journal template not found.');
    }
  }

  async bulkDelete(ids: number[]): Promise<void> {
    await this.templateModel().query().whereIn('id', ids).delete();
  }

  private async prepareTemplate(dto: ManualJournalTemplateDto) {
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
      entries: templateEntries(dto),
    };
  }
}
