import { Button, InputGroup, Popover, Spinner } from '@blueprintjs/core';
import { MagnifyingGlassIcon, XIcon } from '@blueprintjs/icons/next';
import React from 'react';
import intl from 'react-intl-universal';
import { Box } from '../Layout/Box/Box';

interface DashboardSearchButtonProps {
  value: string;
  onChange: (value: string) => void;
  isLoading?: boolean;
}

/**
 * Opens the list search field and lets the user clear its current value.
 */
export function DashboardSearchButton({
  value,
  onChange,
  isLoading = false,
}: DashboardSearchButtonProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleClear = () => {
    onChange('');
    inputRef.current?.focus();
  };

  return (
    <Popover
      minimal
      shouldReturnFocusOnClose
      placement="bottom-end"
      onOpened={() => inputRef.current?.focus()}
      content={
        <Box w={300}>
          <InputGroup
            inputRef={inputRef}
            type="text"
            role="searchbox"
            rightElement={
              <Box display="flex" alignItems="center" h="32px" px={1}>
                {isLoading && <Spinner size={16} />}
                {value.length > 0 && (
                  <Button
                    minimal
                    icon={<XIcon />}
                    aria-label={intl.get('clear')}
                    onClick={handleClear}
                  />
                )}
              </Box>
            }
            style={{ borderRadius: 0 }}
            placeholder={intl.get('search')}
            aria-label={intl.get('search')}
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
        </Box>
      }
    >
      <Button
        minimal
        icon={<MagnifyingGlassIcon />}
        aria-label={intl.get('search')}
        active={value.length > 0}
      />
    </Popover>
  );
}
