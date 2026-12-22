/** True when the server's snapshot is of a different flow than the one on the canvas. */
export function isOtherDraft(shown: string | null, incoming: string | undefined): boolean {
  return shown !== null && incoming !== undefined && shown !== incoming;
}

let active: string | null = null;

/** The flow on the canvas, as the server names it. Edits and agent turns are sent to this draft. */
export function activeDraft(): string | null {
  return active;
}

export function setActiveDraft(draftId: string | null): void {
  active = draftId;
}

/** Names the draft a request is for. Without one, the server uses the workspace's current flow. */
export function draftPath(path: string, draftId: string | null): string {
  return draftId ? `${path}?draft=${encodeURIComponent(draftId)}` : path;
}
