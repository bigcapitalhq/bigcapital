import { Button, Tooltip } from '@blueprintjs/core';
import { EyeOffIcon, EyeOpenIcon } from '@blueprintjs/icons';
import intl from 'react-intl-universal';
import { DashboardComparisonSelect } from './DashboardComparisonSelect';
import { DashboardDateRangeButton } from './DashboardDateRangeButton';
import styles from './HomepageContent.module.css';
import {
  useHomepageComparison,
  useHomepageDateRange,
  useHomepageVisibility,
} from './HomepageProvider';

interface DashboardToolbarProps {
  lastUpdatedMinutes: number;
}

export function DashboardToolbar({
  lastUpdatedMinutes,
}: DashboardToolbarProps) {
  const { dateRange, setDateRange } = useHomepageDateRange();
  const { comparison, setComparison } = useHomepageComparison();
  const { showSensitiveData, setShowSensitiveData } = useHomepageVisibility();

  return (
    <header className={styles.toolbar}>
      <div className={styles.period}>
        <DashboardDateRangeButton
          range={dateRange}
          onRangeChange={setDateRange}
        />
        <DashboardComparisonSelect
          comparison={comparison}
          onComparisonChange={setComparison}
        />
      </div>
      <div className={styles.toolbarStatus}>
        <Tooltip
          content={intl.get(
            showSensitiveData
              ? 'homepage.hide_sensitive_data'
              : 'homepage.show_sensitive_data',
          )}
          placement="top"
        >
          <Button
            type="button"
            variant="minimal"
            size="small"
            aria-label={intl.get('homepage.show_sensitive_data')}
            aria-pressed={showSensitiveData}
            icon={showSensitiveData ? <EyeOpenIcon /> : <EyeOffIcon />}
            onClick={() => setShowSensitiveData(!showSensitiveData)}
          />
        </Tooltip>
        <p className={styles.updatedAt}>
          {intl.get('homepage.updated_minutes_ago', {
            count: lastUpdatedMinutes,
          })}
        </p>
      </div>
    </header>
  );
}
