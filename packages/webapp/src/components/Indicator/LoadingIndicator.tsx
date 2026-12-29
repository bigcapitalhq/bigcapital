// @ts-nocheck
import React, { useState, useEffect, useMemo } from 'react';
import { ContentLoading } from '@/components/Loading';

export function LoadingIndicator({ loading, children, mount = false }) {
  const [rendered, setRendered] = useState(mount);

  useEffect(() => {
    if (!loading) {
      setRendered(true);
    }
  }, [loading]);

  const componentStyle = useMemo(() => {
    return { display: !loading ? 'block' : 'none' };
  }, [loading]);

  const loadingComponent = useMemo(
    () => (
      <div className="dashboard__loading-indicator">
        <ContentLoading />
      </div>
    ),
    [],
  );

  // Renders children with wrapper or without wrapper, in mount mode
  // rendering with wrapper.
  const renderChildren = useMemo(
    () => (mount ? <div style={componentStyle}>{children}</div> : children),
    [children, mount, componentStyle],
  );

  // Render children component or not in loading and in mount mode rendering
  // anyway.
  const renderComponent = useMemo(
    () => (!loading || mount ? renderChildren : null),
    [renderChildren, loading, mount],
  );
  const maybeRenderComponent = rendered && children && renderComponent;
  const maybeRenderLoadingSpinner = loading && loadingComponent;

  return (
    <>
      {maybeRenderLoadingSpinner}
      {maybeRenderComponent}
    </>
  );
}
