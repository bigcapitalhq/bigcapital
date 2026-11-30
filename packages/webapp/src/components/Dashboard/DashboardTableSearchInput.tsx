import { Button, InputGroup } from '@blueprintjs/core';
import React, { useEffect, useRef, useState } from 'react';
import intl from 'react-intl-universal';

interface DashboardTableSearchInputProps {
  value?: string;
  onSearchChange: (searchKeyword: string) => void;
  placeholder?: string;
  debounceMs?: number;
}

/**
 * Inline debounced search input for dashboard table action bars.
 */
export function DashboardTableSearchInput({
  value = '',
  onSearchChange,
  placeholder,
  debounceMs = 300,
}: DashboardTableSearchInputProps) {
  const [inputValue, setInputValue] = useState(value);
  const timerRef = useRef<number | null>(null);
  const lastCommittedRef = useRef(value);

  useEffect(() => {
    if (value !== lastCommittedRef.current) {
      lastCommittedRef.current = value;
      setInputValue(value);
    }
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const commitSearch = (nextValue: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const trimmed = nextValue.trim();
    if (trimmed !== lastCommittedRef.current) {
      lastCommittedRef.current = trimmed;
      onSearchChange(trimmed);
    }
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = event.target.value;
    setInputValue(nextValue);

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const trimmed = nextValue.trim();
      if (trimmed !== lastCommittedRef.current) {
        lastCommittedRef.current = trimmed;
        onSearchChange(trimmed);
      }
    }, debounceMs);
  };

  const handleClear = () => {
    setInputValue('');
    commitSearch('');
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      commitSearch(inputValue);
    } else if (event.key === 'Escape' && inputValue) {
      event.preventDefault();
      handleClear();
    }
  };

  return (
    <InputGroup
      className="dashboard-table-search-input"
      size="small"
      leftIcon="search"
      placeholder={placeholder ?? intl.get('search')}
      value={inputValue}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      data-testId="table-search-input"
      rightElement={
        inputValue ? (
          <Button
            variant="minimal"
            icon="cross"
            size="small"
            aria-label={intl.get('clear', { fallback: 'Clear search' })}
            onClick={handleClear}
          />
        ) : undefined
      }
    />
  );
}
