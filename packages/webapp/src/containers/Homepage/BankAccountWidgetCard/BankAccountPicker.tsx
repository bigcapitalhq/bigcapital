import { Button, Label, MenuItem } from '@blueprintjs/core';
import { CaretDownIcon } from '@blueprintjs/icons/next';
import { Select } from '@blueprintjs/select';
import { useCallback, useId } from 'react';
import styles from './BankAccountWidgetCard.module.css';
import type { BankingAccountsListResponse } from '@bigcapital/sdk-ts';

export type BankAccount = BankingAccountsListResponse[number];

interface BankAccountPickerProps {
  account: BankAccount;
  bankAccounts: BankingAccountsListResponse;
  onSelect: (account: BankAccount) => void;
  showSensitiveData: boolean;
  accountLabel: string;
  accountsLabel: string;
  searchLabel: string;
  noResultsLabel: string;
}

export function BankAccountPicker({
  account,
  bankAccounts,
  onSelect,
  showSensitiveData,
  accountLabel,
  accountsLabel,
  searchLabel,
  noResultsLabel,
}: BankAccountPickerProps) {
  const selectId = useId();
  const matchesAccount = useCallback(
    (query: string, option: BankAccount) => {
      const search = query.trim().toLowerCase();
      return (
        option.name.toLowerCase().includes(search) ||
        (showSensitiveData &&
          (option.code?.toLowerCase().includes(search) ?? false))
      );
    },
    [showSensitiveData],
  );
  // Select forwards this option to QueryList, which declares and consumes it.
  const initialSelection = { initialActiveItem: account };

  return (
    <div className={styles.accountPicker}>
      <Label htmlFor={selectId}>{accountLabel}</Label>
      <Select
        {...initialSelection}
        fill
        items={bankAccounts}
        itemPredicate={matchesAccount}
        itemRenderer={(
          option,
          { handleClick, handleFocus, id, modifiers, ref },
        ) => (
          <MenuItem
            key={option.id}
            id={id}
            ref={ref}
            roleStructure="listoption"
            active={modifiers.active}
            selected={option.id === account.id}
            text={option.name}
            label={showSensitiveData ? option.code : undefined}
            onClick={handleClick}
            onFocus={handleFocus}
          />
        )}
        noResults={<MenuItem disabled text={noResultsLabel} />}
        menuProps={{
          'aria-label': accountsLabel,
          className: styles.accountMenu,
        }}
        inputProps={{ 'aria-label': searchLabel }}
        placeholder={searchLabel}
        popoverProps={{
          minimal: true,
          matchTargetWidth: true,
          captureDismiss: true,
        }}
        onItemSelect={onSelect}
      >
        <Button
          id={selectId}
          type="button"
          autoFocus
          fill
          alignText="start"
          endIcon={<CaretDownIcon />}
          text={account.name}
        />
      </Select>
    </div>
  );
}
