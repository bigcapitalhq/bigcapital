import { Callout, Intent, Spinner } from '@blueprintjs/core';
import { LockIcon } from '@blueprintjs/icons/next';
import intl from 'react-intl-universal';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { Features } from '@/constants/features';
import styles from '@/containers/Sales/SalesChannels/SalesChannels.module.scss';
import { useDashboardMeta } from '@/hooks/query/users/queries';
import {
  useInteractionView,
  useTrackInteraction,
} from '@/hooks/useTrackInteraction';

interface ConnectorAccessProps {
  name: 'WooCommerce';
  children: ReactNode;
}

/**
 * Mounts the register and approval handlers only for an accessible connector.
 */
export function ConnectorAccess({ name, children }: ConnectorAccessProps) {
  const { data, isPending } = useDashboardMeta();

  const feature = data?.features?.find(
    /**
     * Check only the connector the administrator selected.
     */
    (entry) => entry.name === Features[name],
  );
  const track = useTrackInteraction();
  const offer = !!feature?.isLocked && data?.isBigcapitalCloud === false;
  useInteractionView(
    'Feature restriction encountered',
    !!feature && (!feature.isAccessible || feature.isLocked),
    'woocommerce',
  );
  useInteractionView('Upgrade prompt viewed', offer, 'woocommerce');

  /** Track intentional navigation to license activation. */
  function onUpgrade() {
    track('Upgrade clicked', { surface: 'woocommerce' });
  }
  if (isPending) return <Spinner size={30} className={styles.loading} />;
  if (!feature) {
    return (
      <Callout className={styles.loading} intent={Intent.DANGER}>
        {intl.get('sales_channels.load_error')}
      </Callout>
    );
  }
  if (feature.isAccessible && !feature.isLocked) return <>{children}</>;

  return (
    <Callout
      icon={<LockIcon />}
      className={styles.loading}
      data-testId="channel-locked"
    >
      {intl.get(
        feature.isLocked
          ? 'sales_channels.enterprise_required'
          : 'sales_channels.unavailable',
        { name },
      )}{' '}
      {feature.isLocked && data?.isBigcapitalCloud === false && (
        <Link to="/preferences/enterprise" onClick={onUpgrade}>
          {intl.get('enterprise.activate')}
        </Link>
      )}
    </Callout>
  );
}
