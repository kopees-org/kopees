import React from 'react';

/** One setting: what it is on the left, its control on the right (DESIGN.md → Settings). */
export function Row({ label, hint, children }: { label: string; hint?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="settings-row">
      <div>
        <h3>{label}</h3>
        {hint && <p>{hint}</p>}
      </div>
      {children && <div className="settings-control">{children}</div>}
    </div>
  );
}
