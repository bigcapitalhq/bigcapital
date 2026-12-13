import { Tag } from '@blueprintjs/core';
import { Box } from '../Layout';
import styles from './TagsControl.module.scss';
import type { ReactNode } from 'react';
import { useUncontrolled } from '@/hooks/useUncontrolled';

interface TagsControlProps {
  options: Array<{ label: ReactNode; value: string }>;
  initialValue?: string;
  value?: string;
  onValueChange?: (value: string) => void;
}

export function TagsControl({
  options,
  initialValue,
  value,
  onValueChange,
}: TagsControlProps) {
  const [_value, handleChange] = useUncontrolled<string>({
    initialValue,
    value,
    onChange: onValueChange,
    finalValue: '',
  });

  return (
    <Box className={styles.root}>
      {options.map((option) => (
        <Tag
          key={option.value}
          round
          interactive
          onClick={() => handleChange(option.value)}
          minimal={option.value !== _value}
          className={styles.tag}
        >
          {option.label}
        </Tag>
      ))}
    </Box>
  );
}
