import * as FF from 'fp-ts/function';
import React from 'react';
import intl from 'react-intl-universal';
import { useJournalTableEntriesColumns } from './components';
import { useMakeJournalFormContextOptional } from './MakeJournalProvider';
import { updateAdjustEntries, type MakeJournalEntry } from './utils';
import { DataTableEditable } from '@/components';
import { Features } from '@/constants';
import { AbilitySubject, TaxRateAction } from '@/constants/abilityOption';
import { useManualJournalProjects } from '@/hooks/query/manual-journals/queries';
import { useTaxRates } from '@/hooks/query/tax-rates';
import { useFeatureCan } from '@/hooks/state';
import { useAbilityContext } from '@/hooks/utils/useAbilityContext';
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
  const ability = useAbilityContext();
  const { featureCan } = useFeatureCan();
  const showProjects = showDimensions && !templateMode;
  const supportsTaxRates = showDimensions || !!templateMode;
  const canViewTaxRates =
    featureCan(Features.SalesTax) &&
    ability.can(TaxRateAction.View, AbilitySubject.TaxRate);
  const showTaxRates =
    supportsTaxRates &&
    (canViewTaxRates || entries.some((entry) => entry.taxRateId));
  const { data: projects } = useManualJournalProjects(showProjects);
  const { data: taxRates } = useTaxRates({
    enabled: supportsTaxRates && canViewTaxRates,
  });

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
            { value: 'debit', label: intl.get('debit') },
            { value: 'credit', label: intl.get('credit') },
          ],
          projectId: (projects ?? []).map(({ id, name }) => ({
            value: id,
            label: name,
          })),
          taxRateId: (canViewTaxRates ? (taxRates ?? []) : [])
            .filter(
              (taxRate) =>
                taxRate.active ||
                entries.some((entry) => entry.taxRateId === taxRate.id),
            )
            .map(({ id, nameFormatted }) => ({
              value: id,
              label: nameFormatted,
            })),
        },
        autoFocus: ['accountId', 0],
        currencyCode,
      }}
    />
  );
}
