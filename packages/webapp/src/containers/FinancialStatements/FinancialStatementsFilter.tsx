import {
  Classes,
  PopoverInteractionKind,
  Tooltip,
  MenuItem,
  Position,
  type PopoverProps,
} from '@blueprintjs/core';
import classNames from 'classnames';
import React from 'react';
import styled from 'styled-components';
import { filterAccountsOptions } from './constants';
import {
  FFormGroup,
  FSelect,
  MODIFIER,
  FormattedMessage as T,
} from '@/components';
import { CLASSES } from '@/constants/classes';

interface FilterItem {
  key: string;
  name: string;
  hint?: string;
  description?: string;
}

interface FinancialStatementsFilterProps {
  items?: FilterItem[];
  label?: React.ReactNode;
  [key: string]: unknown;
}

const SUBMENU_POPOVER_MODIFIERS: PopoverProps['modifiers'] = {
  flip: { options: { rootBoundary: 'viewport', padding: 20 } },
  offset: { options: { offset: [0, 10] } },
  preventOverflow: { options: { rootBoundary: 'viewport' } },
};

export function FinancialStatementsFilter({
  items = filterAccountsOptions as FilterItem[],
  label = <T id={'filter_accounts'} />,
  ...restProps
}: FinancialStatementsFilterProps) {
  const filterRenderer = (
    { key, name, hint, description }: FilterItem,
    { handleClick }: { handleClick: () => void },
  ) => {
    const menuItem = (
      <MenuItem
        key={key}
        onClick={handleClick}
        multiline={Boolean(description)}
        text={
          description ? (
            <>
              {name}
              <FilterDescription className={Classes.TEXT_MUTED}>
                {description}
              </FilterDescription>
            </>
          ) : (
            name
          )
        }
      />
    );

    if (description) {
      return menuItem;
    }

    return (
      <Tooltip
        key={key}
        interactionKind={PopoverInteractionKind.HOVER}
        position={Position.RIGHT_TOP}
        content={hint}
        modifiers={SUBMENU_POPOVER_MODIFIERS}
        minimal={true}
        className={MODIFIER.SELECT_LIST_TOOLTIP_ITEMS}
      >
        {menuItem}
      </Tooltip>
    );
  };

  return (
    <FFormGroup name={'filterByOption'} label={label} inline={false}>
      <FSelect
        name={'filterByOption'}
        items={items}
        itemRenderer={filterRenderer}
        popoverProps={{ minimal: true }}
        filterable={false}
        textAccessor={'name'}
        labelAccessor={'name'}
        valueAccessor={'key'}
        className={classNames(CLASSES.SELECT_LIST_FILL_POPOVER)}
        {...restProps}
      />
    </FFormGroup>
  );
}

const FilterDescription = styled.small`
  display: block;
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.4;
`;
