import React, { useState } from 'react';
import { HomeDialog } from './HomeDialogs';
import { createWorkspace, openWorkspaceNext, type Region } from './apiConfig';
import { RegionChoice, useRegions } from './RegionChoice';
import './styles/home-page.css';

/** Names a new workspace, creates it and opens it. */
export function NewWorkspaceDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [region, setRegion] = useState<Region | null>(null);
  const regions = useRegions();
  return (
    <HomeDialog
      title="New workspace"
      submitLabel="Create workspace"
      busyLabel="Creating…"
      disabled={!name.trim()}
      onSubmit={async () => {
        const result = await createWorkspace(name.trim(), region);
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
      <RegionChoice regions={regions} value={region} onChange={setRegion} />
    </HomeDialog>
  );
}
