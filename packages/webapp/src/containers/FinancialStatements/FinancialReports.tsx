import { Tab, Tabs } from '@blueprintjs/core';
import React from 'react';
import intl from 'react-intl-universal';
import { Link } from 'react-router-dom';
import { CustomReportsList } from './CustomReports/CustomReportsList';
import { useFilterFinancialReports } from './FilterFinancialReports';
import { For, DashboardInsider } from '@/components';
import { financialReportMenus } from '@/constants/financialReportsMenu';

import '@/style/pages/FinancialStatements/FinancialSheets.scss';

interface FinancialReportsItemProps {
  title: React.ReactNode;
  desc: React.ReactNode;
  link: string;
}

function FinancialReportsItem({
  title,
  desc,
  link,
}: FinancialReportsItemProps) {
  return (
    <div className="financial-reports__item">
      <Link className="title" to={link}>
        {title}
      </Link>
      <p className="desc">{desc}</p>
    </div>
  );
}

interface FinancialReportsSectionProps {
  sectionTitle: React.ReactNode;
  reports: FinancialReportsItemProps[];
}

function FinancialReportsSection({
  sectionTitle,
  reports,
}: FinancialReportsSectionProps) {
  return (
    <div className="financial-reports__section">
      <div className="section-title">{sectionTitle}</div>

      <div className="financial-reports__list">
        <For render={FinancialReportsItem} of={reports} />
      </div>
    </div>
  );
}

export function FinancialReports() {
  const financialReportMenu = useFilterFinancialReports(financialReportMenus);

  return (
    <DashboardInsider name={'financial-reports'}>
      <div className="financial-reports">
        <Tabs id="financial-report-tabs" renderActiveTabPanelOnly>
          <Tab
            id="standard"
            title={intl.get('customReport.standard')}
            panel={
              <For render={FinancialReportsSection} of={financialReportMenu} />
            }
          />
          <Tab
            id="custom"
            title={intl.get('customReport.custom')}
            panel={<CustomReportsList sections={financialReportMenu} />}
          />
        </Tabs>
      </div>
    </DashboardInsider>
  );
}
