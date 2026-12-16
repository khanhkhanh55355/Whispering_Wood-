'use client';
import type { ReactNode } from 'react';
import { Skeleton, type SkeletonProps } from 'boneyard-js/react';
import { useLocale } from '@/features/account/AppProviders';

export interface BoneSkeletonProps {
  name: string;
  loading: boolean;
  fixture: ReactNode;
  children: ReactNode;
  className?: string;
  surface?: 'store' | 'erp';
  snapshotConfig?: SkeletonProps['snapshotConfig'];
}

export function BoneSkeleton({
  name,
  loading,
  fixture,
  children,
  className = '',
  surface = 'store',
  snapshotConfig,
}: BoneSkeletonProps) {
  const { t } = useLocale();
  const loadingText = surface === 'erp' ? t('erp37') : t('loading');

  const fallback = name === 'store-pdp-detail' ? (
    <div className="ww-pdp-placeholder" role="status">
      <div aria-hidden="true">{fixture}</div>
      <span className="sr-only">{loadingText}</span>
    </div>
  ) :
    surface === 'erp' ? (
      <div role="status" className="erp-panel erp-skeleton">
        <span className="ww-shimmer-line ww-shimmer-line--short" aria-hidden="true" />
        <span className="ww-shimmer-line" aria-hidden="true" />
        <span className="ww-shimmer-line ww-shimmer-line--mid" aria-hidden="true" />
        <span className="erp-skeleton-text">{loadingText}</span>
      </div>
    ) : (
      <div role="status" className="ww-skeleton">
        <div className="ww-skeleton-grid" aria-hidden="true">
          {[0, 1, 2].map(item => (
            <div key={item} className="ww-skeleton-card">
              <span className="ww-shimmer-block" />
              <span className="ww-shimmer-line ww-shimmer-line--mid" />
              <span className="ww-shimmer-line ww-shimmer-line--short" />
            </div>
          ))}
        </div>
        <span className="ww-skeleton-label">{loadingText}</span>
      </div>
    );

  // A gallery needs stable document geometry from SSR onward. Captured absolute bones
  // select a viewport after hydration and can move the image before it is revealed.
  if (name === 'store-pdp-detail') {
    return <div className={`ww-bone-wrap ${className}`} data-boneyard={name} aria-busy={loading}>
      {loading ? fallback : children}
    </div>;
  }

  return (
    <div className="ww-bone-region">
    {loading && <span className="sr-only" role="status">{loadingText}</span>}
    <Skeleton
      name={name}
      loading={loading}
      fixture={fixture}
      fallback={fallback}
      className={`ww-bone-wrap ${className}`.trim()}
      boneClass="ww-bone"
      animate="shimmer"
      color="var(--bg-elevated)"
      darkColor="var(--bg-elevated)"
      transition={240}
      select="viewport"
      snapshotConfig={snapshotConfig}
    >
      {children}
    </Skeleton>
    </div>
  );
}
