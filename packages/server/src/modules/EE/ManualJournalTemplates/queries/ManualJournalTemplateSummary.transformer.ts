import { Transformer } from '@/modules/Transformer/Transformer';
import type { ManualJournalTemplateSummaryDto } from '../dtos/ManualJournalTemplate.dto';
import type { ManualJournalTemplate } from '../models/ManualJournalTemplate';

export class ManualJournalTemplateSummaryTransformer extends Transformer {
  transform = ({
    id,
    name,
    basis,
    currencyCode,
    enterAmount,
  }: ManualJournalTemplate): ManualJournalTemplateSummaryDto => ({
    id,
    name,
    basis,
    currencyCode,
    enterAmount,
  });
}
