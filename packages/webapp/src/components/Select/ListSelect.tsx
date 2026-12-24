import { Button, MenuItem, type ButtonProps } from '@blueprintjs/core';
import {
  Select,
  type ItemPredicate,
  type ItemRenderer,
  type SelectProps,
} from '@blueprintjs/select';
import classNames from 'classnames';
import React, { useMemo, useState } from 'react';
import { FormattedMessage as T } from '../FormattedMessage';
import { CLASSES } from '@/constants/classes';

type ItemId = string | number;

/** Uses Blueprint's items list and lets callers customize the selection button. */
type ListSelectProps<Item, TextKey> = Omit<
  SelectProps<Item>,
  'children' | 'itemRenderer' | 'onItemSelect'
> & {
  buttonProps?: ButtonProps;
  defaultText?: React.ReactNode;
  noResultsText?: React.ReactNode;
  isLoading?: boolean;
  textProp: TextKey;
  labelProp?: keyof Item;
  selectedItemProp?: keyof Item;
  selectedItem?: ItemId | null;
  initialSelectedItem?: ItemId;
  itemRenderer?: ItemRenderer<Item>;
  onItemSelect?: (item: Item) => void;
};

/** Reads the configured selection key, defaulting to the item's id. */
function getItemId<Item extends object>(item: Item, key?: keyof Item) {
  const value =
    key !== undefined ? item[key] : 'id' in item ? item.id : undefined;
  return typeof value === 'string' || typeof value === 'number'
    ? value
    : undefined;
}

/** Displays a searchable list with a controlled or initial selection. */
export function ListSelect<
  TextKey extends string,
  Item extends Record<TextKey, string>,
>({
  buttonProps,
  defaultText,
  noResultsText = <T id="no_results" />,
  isLoading = false,
  textProp,
  labelProp,
  selectedItem,
  selectedItemProp,
  initialSelectedItem,
  onItemSelect,
  disabled = false,
  items,
  noResults,
  ...selectProps
}: ListSelectProps<Item, TextKey>) {
  const [selection, setSelection] = useState(initialSelectedItem);
  const currentId = selectedItem === undefined ? selection : selectedItem;
  const currentItem = useMemo(
    () =>
      currentId == null
        ? undefined
        : items.find(
            (option) => getItemId(option, selectedItemProp) === currentId,
          ),
    [items, selectedItemProp, currentId],
  );

  /** Renders the option text and optional secondary label. */
  const itemRenderer: ItemRenderer<Item> = (
    option,
    { handleClick, modifiers, ref },
  ) => {
    const label = labelProp === undefined ? undefined : option[labelProp];
    return (
      <MenuItem
        ref={ref}
        text={option[textProp]}
        key={getItemId(option, selectedItemProp)}
        label={typeof label === 'string' ? label : undefined}
        disabled={modifiers.disabled}
        onClick={handleClick}
      />
    );
  };

  /** Remembers uncontrolled selections and forwards the original item. */
  const handleItemSelect = (option: Item) => {
    if (selectedItem === undefined) {
      setSelection(getItemId(option, selectedItemProp));
    }
    onItemSelect?.(option);
  };

  /** Filters items by their display text, ignoring case. */
  const filterItems: ItemPredicate<Item> = (
    query,
    option,
    _index,
    exactMatch,
  ) => {
    const normalizedTitle = option[textProp].toLowerCase();
    const normalizedQuery = query.toLowerCase();

    return exactMatch
      ? normalizedTitle === normalizedQuery
      : normalizedTitle.includes(normalizedQuery);
  };

  return (
    <Select<Item>
      items={items}
      itemRenderer={itemRenderer}
      onItemSelect={handleItemSelect}
      itemPredicate={filterItems}
      {...selectProps}
      noResults={
        isLoading
          ? 'loading'
          : (noResults ?? <MenuItem disabled={true} text={noResultsText} />)
      }
      disabled={disabled}
      className={classNames(
        CLASSES.FORM_GROUP_LIST_SELECT,
        selectProps.className,
      )}
    >
      <Button
        text={currentItem ? currentItem[textProp] : defaultText}
        loading={isLoading}
        disabled={disabled}
        {...buttonProps}
        fill={true}
      />
    </Select>
  );
}
