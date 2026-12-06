import intl from 'react-intl-universal';
import { BPSelect } from '@/components';
import { CellType } from '@/constants';

export type JournalLineOptionKey = 'side' | 'projectId' | 'taxRateId';

export interface JournalLineOption {
  value: string | number;
  text: string;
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
            text: intl.get('journal_template.unavailable_option', {
              id: value,
            }),
          },
        ]
      : options;

  return (
    <BPSelect<JournalLineOption>
      items={[{ value: '', text: '—' }, ...visibleOptions]}
      selectedValue={value}
      filterable={id !== 'side'}
      popoverProps={{ minimal: true }}
      buttonProps={{
        type: 'button',
        minimal: true,
        small: true,
        alignText: 'left',
        'aria-label': intl.get('journal_template.line_field_label', {
          field: Header,
          index: row.index + 1,
        }),
      }}
      onItemChange={({ value }: JournalLineOption) =>
        payload.updateData(row.index, id, value)
      }
    />
  );
}

JournalLineOptionCell.cellType = CellType.Field;
