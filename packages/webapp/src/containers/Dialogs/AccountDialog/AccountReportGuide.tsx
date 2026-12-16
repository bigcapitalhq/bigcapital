import { Classes } from '@blueprintjs/core';
import { useId } from 'react';
import intl from 'react-intl-universal';
import {
  balanceSheet,
  describePlacement,
  findReportRow,
  profitAndLoss,
} from './accountReportGuideUtils';
import { AccountReportSheet } from './AccountReportSheet';
import styles from '@/style/pages/Accounts/AccountFormDialog.module.scss';

/** Shows the account's report placement as the user changes the account type. */
export function AccountReportGuide({ accountType }: { accountType: string }) {
  const titleId = useId();
  const selected = findReportRow(accountType);

  return (
    <aside className={styles.guide} aria-labelledby={titleId}>
      <span className={styles.guideTitle} id={titleId}>
        {intl.get('accounts.report_guide.title')}
      </span>
      <p className={Classes.TEXT_MUTED} role="status">
        {describePlacement(selected)}
      </p>

      <div className={styles.sheets}>
        <AccountReportSheet
          title={intl.get('accounts.report_guide.profit_loss')}
          rows={profitAndLoss}
          selected={selected}
        />
        <div className={styles.connector} aria-hidden="true" />
        <AccountReportSheet
          title={intl.get('balance_sheet')}
          rows={balanceSheet}
          selected={selected}
        />
      </div>
    </aside>
  );
}
