import { Transformer } from '@/modules/Transformer/Transformer';
import type { ManualJournalTemplateResponseDto } from '../dtos/ManualJournalTemplate.dto';
import type { ManualJournalTemplate } from '../models/ManualJournalTemplate';

export class ManualJournalTemplateTransformer extends Transformer {
  transform = ({
    id,
    name,
    description,
    reference,
    basis,
    currencyCode,
    enterAmount,
    entries,
  }: ManualJournalTemplate): ManualJournalTemplateResponseDto => ({
    id,
    name,
    description,
    reference,
    basis,
    currencyCode,
    enterAmount,
    entries: entries.map(({ accountId, side, amount, note }) => ({
      accountId,
      side,
      ...(note !== null && note !== undefined && { note }),
      ...(enterAmount &&
        amount !== null &&
        amount !== undefined && { amount: Number(amount) }),
    })),
  });
}
