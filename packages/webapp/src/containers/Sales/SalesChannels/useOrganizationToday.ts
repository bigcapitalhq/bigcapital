import { useCurrentOrganizationMetadata } from '@/hooks/query/organization';

/**
 * Returns today's calendar date in the organization's time zone for date inputs.
 */
export function useOrganizationToday() {
  const metadata = useCurrentOrganizationMetadata();
  // The date input requires YYYY-MM-DD even when the displayed organization date differs.
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: metadata?.timezone || 'UTC',
  }).format(new Date());
}
