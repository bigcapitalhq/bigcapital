import { useParams } from 'react-router-dom';
import { BudgetDetails } from './BudgetDetails';
import { BudgetDetailsProvider } from './BudgetDetailsProvider';

/**
 * Budget details page.
 */
export function BudgetDetailsPage() {
  const { id } = useParams<{ id?: string }>();
  const budgetId = id ? parseInt(id, 10) : undefined;

  return (
    <BudgetDetailsProvider budgetId={budgetId}>
      <BudgetDetails />
    </BudgetDetailsProvider>
  );
}
