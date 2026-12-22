import { startOfMonth, startOfToday, subMonths } from 'date-fns';
import { createContext, useContext, useMemo, useState } from 'react';
import { dashboardPeriod } from './dashboardData';
import type { DashboardComparison } from './dashboardData';
import type { DashboardDateRange } from './dashboardTypes';
import type { ReactNode } from 'react';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';

interface HomepageDateRangeValue {
  dateRange: DashboardDateRange;
  setDateRange: (dateRange: DashboardDateRange) => void;
}

interface HomepageComparisonValue {
  comparison: DashboardComparison;
  setComparison: (comparison: DashboardComparison) => void;
}

interface HomepageVisibilityValue {
  showSensitiveData: boolean;
  setShowSensitiveData: (show: boolean) => void;
}

const HomepageDateRangeContext = createContext<HomepageDateRangeValue | null>(
  null,
);
const HomepageComparisonContext = createContext<HomepageComparisonValue | null>(
  null,
);
const HomepageVisibilityContext = createContext<HomepageVisibilityValue | null>(
  null,
);

export function HomepageProvider({ children }: { children: ReactNode }) {
  const [dateRange, setDateRange] = useState<DashboardDateRange>(() => {
    const today = startOfToday();
    return [startOfMonth(subMonths(today, 5)), today];
  });
  const [comparison, setComparison] = useState<DashboardComparison>(
    dashboardPeriod.comparison,
  );
  const [showSensitiveData, setShowSensitiveData] = useLocalStorage(
    'homepage.show_sensitive_data',
    true,
  );

  const dateRangeValue = useMemo(
    () => ({ dateRange, setDateRange }),
    [dateRange],
  );
  const comparisonValue = useMemo(
    () => ({ comparison, setComparison }),
    [comparison],
  );
  const visibilityValue = useMemo(
    () => ({ showSensitiveData, setShowSensitiveData }),
    [showSensitiveData, setShowSensitiveData],
  );

  return (
    <HomepageDateRangeContext.Provider value={dateRangeValue}>
      <HomepageComparisonContext.Provider value={comparisonValue}>
        <HomepageVisibilityContext.Provider value={visibilityValue}>
          {children}
        </HomepageVisibilityContext.Provider>
      </HomepageComparisonContext.Provider>
    </HomepageDateRangeContext.Provider>
  );
}

export function useHomepageDateRange() {
  const context = useContext(HomepageDateRangeContext);
  if (!context) {
    throw new Error(
      'useHomepageDateRange must be used within HomepageProvider.',
    );
  }
  return context;
}

export function useHomepageComparison() {
  const context = useContext(HomepageComparisonContext);
  if (!context) {
    throw new Error(
      'useHomepageComparison must be used within HomepageProvider.',
    );
  }
  return context;
}

export function useHomepageVisibility() {
  const context = useContext(HomepageVisibilityContext);
  if (!context) {
    throw new Error(
      'useHomepageVisibility must be used within HomepageProvider.',
    );
  }
  return context;
}
