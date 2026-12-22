/** True when the server's snapshot is of a different flow than the one on the canvas. */
export function isOtherDraft(shown: string | null, incoming: string | undefined): boolean {
  return shown !== null && incoming !== undefined && shown !== incoming;
}

/** Names the draft a request is for. Without one, the server uses the workspace's current flow. */
export function draftPath(path: string, draftId: string | null): string {
  return draftId ? `${path}?draft=${encodeURIComponent(draftId)}` : path;
}
