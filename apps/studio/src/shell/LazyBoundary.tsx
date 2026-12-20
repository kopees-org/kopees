import React, { Suspense } from 'react';

/**
 * Suspense plus an error boundary for code-split parts of Studio. If a chunk fails to load
 * (offline, or a new deploy replaced the file an open tab expects), it offers a reload
 * instead of blanking the page.
 */
export function LazyBoundary({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <ChunkErrorBoundary label={label}>
      <Suspense
        fallback={
          <div className="page-loading" role="status" aria-live="polite">
            Loading {label}…
          </div>
        }
      >
        {children}
      </Suspense>
    </ChunkErrorBoundary>
  );
}

class ChunkErrorBoundary extends React.Component<
  { label: string; children: React.ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="page-loading" role="alert">
        <p>{this.props.label} couldn't load. Studio may have been updated, or you may be offline.</p>
        <button type="button" className="primary-btn" onClick={() => window.location.reload()}>
          Reload Studio
        </button>
      </div>
    );
  }
}
