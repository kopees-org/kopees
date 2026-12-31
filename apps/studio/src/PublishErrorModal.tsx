import React, { useEffect } from 'react';
import type { FlowGraphIssue } from '@kopees/core';
import { IconAlert, IconFlowMap } from './icons';

interface PublishErrorModalProps {
  open: boolean;
  graphIssues: FlowGraphIssue[];
  schemaErrors: string[];
  isFlowMapOpen: boolean;
  onClose: () => void;
  onOpenFlowMap: () => void;
  onFocusScreen: (screenId: string) => void;
}

const ISSUE_LABELS: Record<FlowGraphIssue['code'], string> = {
  disconnected_screen: 'Disconnected',
  unreachable_screen: 'Unreachable',
  no_completion_path: 'No Path to Finish',
  dead_end_screen: 'Dead End',
  missing_target: 'Missing Target',
  sample_reviews: 'Example Reviews',
  interaction: 'Interaction',
  calculation: 'Calculated Result',
  reserved_key: 'Answer Key',
};

export function PublishErrorModal({
  open,
  graphIssues,
  schemaErrors,
  isFlowMapOpen,
  onClose,
  onOpenFlowMap,
  onFocusScreen,
}: PublishErrorModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const totalCount = graphIssues.length + schemaErrors.length;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        className="modal-panel publish-error-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="pub-err-title"
        aria-describedby="pub-err-desc"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="publish-err-header">
          <div className="publish-err-icon" aria-hidden="true">
            <IconAlert size={20} />
          </div>
          <div className="publish-err-heading">
            <h2 id="pub-err-title">This flow can’t be published yet</h2>
            <p id="pub-err-desc" className="modal-sub">
              {totalCount === 1
                ? 'Fix 1 issue first.'
                : `Fix ${totalCount} issues first.`}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close publish error dialog"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <ul className="publish-err-list" aria-label="Flow errors blocking publish">
          {graphIssues.map((issue, idx) => (
            <li key={`${issue.code}-${issue.screenId ?? idx}`} className="publish-err-item">
              <div className="publish-err-item-main">
                <div className="publish-err-item-top">
                  <span className={`publish-err-badge code-${issue.code}`}>
                    {ISSUE_LABELS[issue.code]}
                  </span>
                  {issue.screenName && <strong className="publish-err-screen">{issue.screenName}</strong>}
                </div>
                <p className="publish-err-msg">{issue.message}</p>
              </div>
              {issue.screenId && (
                <button
                  type="button"
                  className="ghost-sm-btn publish-err-locate"
                  onClick={() => {
                    onFocusScreen(issue.screenId!);
                    onClose();
                  }}
                >
                  Locate →
                </button>
              )}
            </li>
          ))}

          {schemaErrors.map((msg, idx) => (
            <li key={`schema-${idx}`} className="publish-err-item">
              <div className="publish-err-item-main">
                <div className="publish-err-item-top">
                  <span className="publish-err-badge code-missing_target">Schema Error</span>
                </div>
                <p className="publish-err-msg">{msg}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="publish-err-footer">
          <button type="button" className="secondary-btn" onClick={onClose}>
            Close
          </button>
          {!isFlowMapOpen && graphIssues.some((issue) => issue.code !== 'sample_reviews') && (
            <button
              type="button"
              className="primary-btn"
              onClick={() => {
                onOpenFlowMap();
                onClose();
              }}
            >
              <IconFlowMap size={13} />
              <span>Fix in Flow Map</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
