import { startOfMonth, startOfToday, subMonths } from 'date-fns';
import { createContext, useContext, useState } from 'react';
import { dashboardPeriod } from './dashboardData';
import type { DashboardComparison } from './dashboardData';
import type { DashboardDateRange } from './dashboardTypes';
import type { ReactNode } from 'react';
import { useLocalStorage } from '@/hooks/utils/useLocalStorage';

interface HomepageContextValue {
  dateRange: DashboardDateRange;
  setDateRange: (dateRange: DashboardDateRange) => void;
  comparison: DashboardComparison;
  setComparison: (comparison: DashboardComparison) => void;
  showSensitiveData: boolean;
  setShowSensitiveData: (show: boolean) => void;
}

const HomepageContext = createContext<HomepageContextValue | undefined>(
  undefined,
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

  const value = {
    dateRange,
    setDateRange,
    comparison,
    setComparison,
    showSensitiveData,
    setShowSensitiveData,
  };

  return (
    <HomepageContext.Provider value={value}>
      {children}
    </HomepageContext.Provider>
  );
}

export function useHomepageContext() {
  const context = useContext(HomepageContext);
  if (!context) {
    throw new Error('useHomepageContext must be used within HomepageProvider.');
  }
  return context;
}
