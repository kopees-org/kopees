import React, { useState } from 'react';
import { HomeDialog } from './HomeDialogs';
import { createWorkspace, openWorkspaceNext } from './apiConfig';
import './styles/home-page.css';

/** Names a new workspace, creates it and opens it. */
export function NewWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  return (
    <HomeDialog
      title="New workspace"
      submitLabel="Create workspace"
      busyLabel="Creating…"
      disabled={!name.trim()}
      onSubmit={async () => {
        const result = await createWorkspace(name.trim());
        if (!result.ok) return result.error;
        openWorkspaceNext(result.workspace.id);
        // Studio's draft and live stream belong to one workspace: start fresh. The name is
        // already chosen, so setup opens on the step after it.
        window.location.assign('/?setup=app');
        return null;
      }}
      onClose={onClose}
    >
      <p className="modal-sub">Use one for each app or brand. It has its own flows, results, API keys and members. Nothing in it is live until you publish.</p>
      <label className="home-field">
        <span>Name</span>
        <input value={name} maxLength={80} autoFocus autoComplete="off" placeholder="e.g. Focus" onChange={(e) => setName(e.target.value)} />
      </label>
    </HomeDialog>
  );
}
