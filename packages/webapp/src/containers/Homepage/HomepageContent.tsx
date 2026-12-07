import intl from 'react-intl-universal';
import { dashboardPeriod } from './dashboardData';
import { DashboardToolbar } from './DashboardToolbar';
import { DashboardWidgetGrid } from './DashboardWidgetGrid';
import styles from './HomepageContent.module.css';

export function HomepageContent() {
  return (
    <main className={styles.root} aria-label={intl.get('homepage.title')}>
      <DashboardToolbar
        lastUpdatedMinutes={dashboardPeriod.lastUpdatedMinutes}
      />
      <DashboardWidgetGrid />
    </main>
  );
}
