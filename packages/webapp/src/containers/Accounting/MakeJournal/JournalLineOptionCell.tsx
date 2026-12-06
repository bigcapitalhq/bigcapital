import { HTMLSelect } from '@blueprintjs/core';
import intl from 'react-intl-universal';
import { CellType } from '@/constants';

export type JournalLineOptionKey = 'side' | 'projectId' | 'taxRateId';

export interface JournalLineOption {
  value: string | number;
  label: string;
}

interface JournalLineOptionCellProps {
  row: { index: number };
  column: { id: JournalLineOptionKey; Header: string };
  cell: { value?: string | number };
  payload: {
    lineOptions: Record<JournalLineOptionKey, JournalLineOption[]>;
    updateData: (
      index: number,
      key: JournalLineOptionKey,
      value: string | number,
    ) => void;
  };
}

export function JournalLineOptionCell({
  row,
  column,
  cell,
  payload,
}: JournalLineOptionCellProps) {
  const { id, Header } = column;
  const options = payload.lineOptions[id];
  const value = cell.value ?? '';
  const visibleOptions =
    value !== '' && !options.some((option) => option.value === value)
      ? [
          ...options,
          {
            value,
            label: intl.get('journal_template.unavailable_option', {
              id: value,
            }),
          },
        ]
      : options;

  return (
    <HTMLSelect
      aria-label={intl.get('journal_template.line_field_label', {
        field: Header,
        index: row.index + 1,
      })}
      fill
      minimal
      options={[{ value: '', label: '—' }, ...visibleOptions]}
      value={value}
      onChange={(event) => {
        const selected = visibleOptions.find(
          (option) => String(option.value) === event.target.value,
        );
        payload.updateData(row.index, id, selected?.value ?? '');
      }}
    />
  );
}

JournalLineOptionCell.cellType = CellType.Field;
