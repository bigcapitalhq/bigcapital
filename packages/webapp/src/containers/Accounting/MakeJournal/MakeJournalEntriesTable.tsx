import * as FF from 'fp-ts/function';
import intl from 'react-intl-universal';
import { useJournalTableEntriesColumns } from './components';
import { useMakeJournalFormContextOptional } from './MakeJournalProvider';
import { updateAdjustEntries, type MakeJournalEntry } from './utils';
import type { TaxRatesListResponse } from '@bigcapital/sdk-ts';
import { DataTableEditable } from '@/components';
import {
  saveInvoke,
  updateMinEntriesLines,
  updateRemoveLineByIndex,
  updateAutoAddNewLine,
  updateTableCell,
} from '@/utils';

type MakeJournalEntriesTableProps = {
  onChange?: (entries: MakeJournalEntry[]) => void;
  entries: MakeJournalEntry[];
  defaultEntry: MakeJournalEntry;
  error?: unknown;
  initialLinesNumber?: number;
  minLinesNumber?: number;
  currencyCode?: string;
  accounts?: any[];
  contacts?: any[];
  branches?: any[];
  trackingCategories?: any[];
  taxRates?: TaxRatesListResponse;
  usedCategoryIds?: Set<number>;
  templateMode?: 'type' | 'amount';
  showDimensions?: boolean;
};

/**
 * Make journal entries table component.
 */
export function MakeJournalEntriesTable({
  onChange,
  entries,
  defaultEntry,
  error,
  initialLinesNumber = 1,
  minLinesNumber = 1,
  currencyCode,
  accounts: accountsProp,
  contacts: contactsProp,
  branches: branchesProp,
  trackingCategories: trackingCategoriesProp,
  taxRates: taxRatesProp,
  usedCategoryIds,
  templateMode,
  showDimensions = false,
}: MakeJournalEntriesTableProps) {
  const context = useMakeJournalFormContextOptional();
  const accounts = accountsProp ?? context?.accounts ?? [];
  const contacts = contactsProp ?? context?.contacts ?? [];
  const branches = branchesProp ?? context?.branches ?? [];
  const trackingCategories =
    trackingCategoriesProp ?? context?.trackingCategories ?? [];
  const showProjects = showDimensions && !templateMode;
  const projects = showProjects ? (context?.projects ?? []) : [];
  const taxRates = templateMode ? taxRatesProp : context?.taxRates;
  const showTaxRates =
    (showDimensions || !!templateMode) &&
    (taxRates !== undefined || entries.some((entry) => entry.taxRateId));

  // Memorized data table columns.
  const columns = useJournalTableEntriesColumns({
    trackingCategories,
    usedCategoryIds,
    templateMode,
    showProjects,
    showTaxRates,
  });

  // Handles update datatable data.
  const handleUpdateData = (
    rowIndex: number,
    columnId: string,
    value: string | number | unknown[],
  ) => {
    const updatedRows = updateTableCell(rowIndex, columnId, value)(entries);
    const adjustedRows = templateMode
      ? updatedRows
      : updateAdjustEntries(rowIndex, columnId, value)(updatedRows);
    const autoAddFields = templateMode
      ? ['accountId', 'credit', 'debit', 'note', 'taxRateId']
      : ['accountId', 'credit', 'debit'];
    const newRows = updateAutoAddNewLine(
      defaultEntry,
      autoAddFields,
    )(adjustedRows);

    saveInvoke(onChange, newRows);
  };

  // Handle remove datatable row.
  const handleRemoveRow = (rowIndex: number) => {
    const newRows: MakeJournalEntry[] = FF.pipe(
      entries, // Remove the line by the given index.
      updateRemoveLineByIndex(rowIndex), // Ensure minimum lines count.
      updateMinEntriesLines(minLinesNumber, defaultEntry),
    );

    saveInvoke(onChange, newRows);
  };

  return (
    <DataTableEditable
      columns={columns}
      data={entries}
      sticky={true}
      totalRow={true}
      payload={{
        accounts,
        errors: error,
        updateData: handleUpdateData,
        removeRow: handleRemoveRow,
        contacts,
        branches,
        trackingCategories,
        lineOptions: {
          side: [
            { value: 'debit', text: intl.get('debit') },
            { value: 'credit', text: intl.get('credit') },
          ],
          projectId: projects.map(({ id, name }) => ({
            value: id,
            text: name,
          })),
          taxRateId: (showTaxRates ? (taxRates ?? []) : [])
            .filter(
              (taxRate) =>
                taxRate.active ||
                entries.some((entry) => entry.taxRateId === taxRate.id),
            )
            .map(({ id, nameFormatted }) => ({
              value: id,
              text: nameFormatted,
            })),
        },
        autoFocus: ['accountId', 0],
        currencyCode,
      }}
    />
  );
}
