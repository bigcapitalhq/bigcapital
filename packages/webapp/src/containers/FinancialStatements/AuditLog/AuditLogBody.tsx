import React from 'react';
import { FinancialReportBody } from '../FinancialReportPage';
import { useAuditLogContext } from './AuditLogProvider';
import { AuditLogTable } from './AuditLogTable';
import { ContentLoading } from '@/components/Loading';

/**
 * Audit Log Body
 */
function AuditLogBody() {
  const { isLoading } = useAuditLogContext();

  return (
    <FinancialReportBody>
      {isLoading ? (
        <div style={{ padding: 20 }}>
          <ContentLoading />
        </div>
      ) : (
        <AuditLogTable />
      )}
    </FinancialReportBody>
  );
}

export { AuditLogBody };
