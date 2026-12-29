import { MenuItem, mergeRefs, Tooltip } from '@blueprintjs/core';
import React, { useState } from 'react';
import intl from 'react-intl-universal';
import type { AccountTypesList } from '@bigcapital/sdk-ts';
import type { ItemRendererProps } from '@blueprintjs/select';
import { FSelect } from '@/components/Forms';
import styles from '@/style/pages/Accounts/AccountFormDialog.module.scss';

type FSelectProps = React.ComponentProps<typeof FSelect>;
type AccountType = AccountTypesList[number];

interface AccountsTypesSelectProps extends Omit<FSelectProps, 'items'> {
  items: AccountTypesList;
}

/**
 * Explains an account type when the user hovers over or focuses its menu item.
 */
function AccountTypeItemRenderer(
  item: AccountType,
  { handleClick, handleFocus, id, modifiers, ref }: ItemRendererProps,
) {
  if (!modifiers.matchesPredicate) {
    return null;
  }
  const help = intl.get(`accounts.type_help.${item.key}`);
  const helpId = `${id}-help`;
  return (
    <Tooltip
      key={item.key}
      content={
        <span id={helpId} role="tooltip">
          {help}
        </span>
      }
      disabled={!help || modifiers.disabled}
      placement="right"
      transitionDuration={0}
      modifiers={{
        flip: { options: { fallbackPlacements: ['left', 'top', 'bottom'] } },
      }}
      portalClassName={styles.helpTooltip}
      renderTarget={
        /**
         * Keep the menu item as a direct child of the list for keyboard navigation.
         */
        ({ isOpen, ref: tooltipRef, ...targetProps }) => (
          <MenuItem
            {...targetProps}
            ref={mergeRefs(ref, tooltipRef)}
            id={id}
            role="option"
            active={modifiers.active}
            disabled={modifiers.disabled}
            aria-describedby={isOpen ? helpId : undefined}
            text={item.label}
            onClick={handleClick}
            onFocusCapture={handleFocus}
            data-testId={'account-type-option'}
          />
        )
      }
    />
  );
}

/**
 * Renders the account type picker with the caller's button attributes.
 */
export function AccountsTypesSelect({
  buttonProps,
  popoverProps,
  ...props
}: AccountsTypesSelectProps): React.ReactElement {
  // Use Formik's selection on open. A null active item means the search has no match.
  const [activeItem, setActiveItem] = useState<AccountType | null>();

  return (
    <FSelect<AccountType>
      valueAccessor={'key'}
      textAccessor={'label'}
      {...(activeItem !== undefined && { activeItem })}
      onActiveItemChange={setActiveItem}
      resetOnClose
      popoverProps={{
        ...popoverProps,
        /**
         * Start each search at the selected account type.
         */
        onOpening: (node: HTMLElement) => {
          setActiveItem(undefined);
          popoverProps?.onOpening?.(node);
        },
      }}
      placeholder={intl.get('select_account_type')}
      buttonProps={{ 'data-testId': 'account-type-select', ...buttonProps }}
      itemRenderer={AccountTypeItemRenderer}
      {...props}
    />
  );
}
