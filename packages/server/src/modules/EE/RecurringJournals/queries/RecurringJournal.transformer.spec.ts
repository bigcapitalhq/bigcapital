import { RecurringJournalTransformer } from './RecurringJournal.transformer';

describe('RecurringJournalTransformer', () => {
  it.each([
    ['EUR', '€1,234.50'],
    [null, '$1,234.50'],
  ])(
    'formats the amount with a currency symbol when the journal currency is %s',
    (currencyCode, expected) => {
      const transformer = new RecurringJournalTransformer();
      transformer.setContext({
        organization: { baseCurrency: 'USD' },
        exportAls: {},
      });

      const [journal] = transformer.work([{ amount: 1234.5, currencyCode }]);

      expect(journal.amountFormatted).toBe(expected);
    },
  );
});
