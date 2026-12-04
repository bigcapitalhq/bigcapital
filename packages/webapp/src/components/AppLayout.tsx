import { DashboardThemeProvider } from './Dashboard/DashboardThemeProvider';
import type { PropsWithChildren } from 'react';
import { GlobalErrors } from '@/containers/GlobalErrors/GlobalErrors';

export function AppLayout({ children }: PropsWithChildren) {
  return (
    <div className="App">
      <DashboardThemeProvider>
        {children}
        <GlobalErrors />
      </DashboardThemeProvider>
    </div>
  );
}
