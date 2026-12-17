import React, { useEffect } from 'react';
import type { Screen } from '@kopees/core';

interface ConfirmDeleteModalProps {
  screen: Screen | null;
  referencingCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  screen,
  referencingCount,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  useEffect(() => {
    if (!screen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, onCancel]);

  if (!screen) return null;

  return (
    <div className="modal-backdrop" onMouseDown={onCancel}>
      <div
        className="modal-panel confirm-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="del-title"
        aria-describedby="del-desc"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="confirm-icon" aria-hidden="true">
          !
        </div>
        <h2 id="del-title">Delete “{screen.name}”?</h2>
        <p id="del-desc" className="modal-sub">
          This removes the screen from your onboarding flow.
          {referencingCount > 0
            ? ` ${referencingCount} transition rule${referencingCount === 1 ? '' : 's'} pointing to this screen will also be cleaned up.`
            : ' You can still revert with Undo (⌘Z).'}
        </p>
        <div className="confirm-actions">
          <button type="button" className="secondary-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="danger-btn" onClick={onConfirm}>
            Delete Screen
          </button>
        </div>
      </div>
    </div>
  );
}
