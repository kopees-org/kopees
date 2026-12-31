import React from 'react';

const COUNT = { tiles: 4, cards: 6, rows: 4, chart: 1 } as const;

/** Grey shapes where the content will be. Screen readers get the label instead. */
export function LoadingShapes({ label, shape }: { label: string; shape: keyof typeof COUNT }) {
  return (
    <div className="loading-shapes" role="status">
      <span className="sr-only">{label}…</span>
      <div className={`loading-${shape}`} aria-hidden="true">
        {Array.from({ length: COUNT[shape] }, (_, i) => (
          <span key={i} />
        ))}
      </div>
    </div>
  );
}
