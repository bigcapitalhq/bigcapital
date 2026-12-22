import React from 'react';
import { BudgetFormHeaderFields } from './BudgetFormHeaderFields';
import { PageForm } from '@/components';

/**
 * Budget form header section.
 */
export function BudgetFormHeader() {
  return (
    <PageForm.Header>
      <BudgetFormHeaderFields />
    </PageForm.Header>
  );
}
