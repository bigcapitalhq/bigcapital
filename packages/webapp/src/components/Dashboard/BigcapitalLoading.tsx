import classNames from 'classnames';
import React from 'react';
import { BigcapitalAlt, BigcapitalLogo } from '../Icons/BigcapitalAlt';
import { useIsDarkMode } from '@/hooks/useDarkMode';

import '@/style/components/BigcapitalLoading.scss';

interface BigcapitalLoadingProps {
  className?: string;
}

/**
 * Bigcapital logo loading.
 */
export default function BigcapitalLoading({
  className,
}: BigcapitalLoadingProps) {
  const isDarkmode = useIsDarkMode();

  return (
    <div className={classNames('bigcapital-loading', className)}>
      <div className="center">
        {isDarkmode ? (
          <BigcapitalAlt
            height={37}
            width={228}
            color="#fff"
            className="bigcapital-logo"
          />
        ) : (
          <BigcapitalLogo height={37} width={228} />
        )}
      </div>
    </div>
  );
}
