import { Intent } from '@blueprintjs/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { AppToaster, FormattedMessage as T } from '@/components';
import { workspacesKeys } from '@/ee/workspaces/hooks/query';
import { AccountsQueryKeys } from '@/hooks/query/accounts';
import { invalidateBankRecognitionQueries } from '@/hooks/query/banking/invalidate-banking';
import { CashflowAccountsQueryKeys } from '@/hooks/query/cashflow-accounts';
import { invalidateDeliveredEstimateQueries } from '@/hooks/query/estimates/queries';
import { invalidateDeliveredInvoiceQueries } from '@/hooks/query/invoices/queries';
import { notificationsKeys } from '@/hooks/query/notifications';
import { usersKeys } from '@/hooks/query/users/query-keys';
import { useAuthOrganizationId, useAuthToken } from '@/hooks/state';

/**
 * Keeps dashboard notifications connected to the active workspace.
 */
export function DashboardSockets() {
  const client = useQueryClient();
  const token = useAuthToken();
  const organizationId = useAuthOrganizationId();

  useEffect(() => {
    if (!token || !organizationId) {
      return;
    }
    const socket = io('/', {
      path: '/socket',
      auth: { token, organizationId },
    });
    socket.on('NEW_TRANSACTIONS_DATA', () => {
      client.invalidateQueries({ queryKey: [AccountsQueryKeys.ACCOUNTS] });
      client.invalidateQueries({
        queryKey: [AccountsQueryKeys.ACCOUNT_TRANSACTION],
      });
      client.invalidateQueries({
        queryKey: [CashflowAccountsQueryKeys.CASH_FLOW_ACCOUNTS],
      });
      client.invalidateQueries({
        queryKey: [CashflowAccountsQueryKeys.CASH_FLOW_TRANSACTIONS],
      });

      AppToaster.show({
        message: 'The Plaid connected accounts have been updated.',
        intent: Intent.SUCCESS,
      });
    });

    socket.on('BANK_TRANSACTIONS_RECOGNIZED', () => {
      invalidateBankRecognitionQueries(client);
    });

    /** The mail worker can post a draft after the user has left the composer. */
    socket.on('SALE_INVOICE_DELIVERED', () => {
      invalidateDeliveredInvoiceQueries(client);
    });

    /** Refresh the estimate even when the sender has already left the drawer. */
    socket.on('SALE_ESTIMATE_DELIVERED', () => {
      invalidateDeliveredEstimateQueries(client);
    });

    /**
     * Reloads the effective feature flags after the server revalidates a license.
     */
    socket.on('ENTERPRISE_LICENSE_CHANGED', () => {
      client.invalidateQueries({ queryKey: usersKeys.dashboardMeta() });
    });

    socket.on('SUBSCRIPTION_CHANGED', () => {
      client.invalidateQueries({ queryKey: ['GetSubscriptions'] });
    });
    socket.on('WORKSPACES_CHANGED', () => {
      client.invalidateQueries({ queryKey: workspacesKeys.all() });
      AppToaster.show({
        message: <T id={'workspaces.workspace_ready_to_switch'} />,
        intent: Intent.SUCCESS,
      });
    });

    // Listen for real-time notifications
    socket.on('NOTIFICATION', (notification: any) => {
      // Invalidate notification queries to refresh counts and lists
      client.invalidateQueries({ queryKey: notificationsKeys.all() });
      client.invalidateQueries({ queryKey: notificationsKeys.unreadCount() });

      // Show toast notification
      AppToaster.show({
        message: notification.title,
        intent:
          notification.type === 'error'
            ? Intent.DANGER
            : notification.type === 'warning'
              ? Intent.WARNING
              : notification.type === 'success'
                ? Intent.SUCCESS
                : Intent.PRIMARY,
        timeout: 5000,
      });
    });

    return () => {
      socket.removeAllListeners();
      socket.close();
    };
  }, [client, token, organizationId]);
  return null;
}
