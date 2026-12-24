import React, { useEffect, useRef, useState } from 'react';
import type { PlatformWeights } from '@kopees/core';
import type { PublishTargets } from '../campaigns';
import { useAuth } from '../AuthGate';
import { fetchMembers, type WorkspaceMember } from '../apiConfig';
import type { UnreadableText } from '../unreadableText';
import { IconAlert, IconCopy } from '../icons';

/** One variant of a placement, as `GET /v1/studio/placements` returns it. */
export interface PlacementVariantSummary {
  id: string;
  weight: number;
  platformWeights?: PlatformWeights;
  version: number;
  updatedAt?: string;
  /** Who published this version. Missing when the server doesn't know. */
  publisher?: Publisher;
}

export type Publisher = { type: 'person'; userId: string } | { type: 'mcp' } | { type: 'key' };

export interface PlacementSummary {
  placement: string;
  variants: PlacementVariantSummary[];
}

/**
 * Reads `GET /v1/studio/placements`, whose variants carry the whole published flow, into the
 * small summary the popover needs. Anything malformed is skipped rather than thrown.
 */
export function toPlacementSummaries(body: unknown): PlacementSummary[] {
  const list = (body as { placements?: unknown } | null)?.placements;
  if (!Array.isArray(list)) return [];
  const publishers = readPublishers((body as { publishers?: unknown }).publishers);
  return list.flatMap((p): PlacementSummary[] => {
    const placement = (p as { placement?: unknown })?.placement;
    const variants = (p as { variants?: unknown })?.variants;
    if (typeof placement !== 'string' || !Array.isArray(variants)) return [];
    return [
      {
        placement,
        variants: variants.flatMap((v): PlacementVariantSummary[] => {
          const raw = v as { id?: unknown; weight?: unknown; platformWeights?: PlatformWeights; flow?: { version?: unknown; updatedAt?: unknown } };
          if (typeof raw?.id !== 'string' || typeof raw.flow?.version !== 'number') return [];
          return [
            {
              id: raw.id,
              weight: typeof raw.weight === 'number' ? raw.weight : 0,
              ...(raw.platformWeights ? { platformWeights: raw.platformWeights } : {}),
              version: raw.flow.version,
              updatedAt: typeof raw.flow.updatedAt === 'string' ? raw.flow.updatedAt : undefined,
              ...publishers.get(slotKey(placement, raw.id)),
            },
          ];
        }),
      },
    ];
  });
}

const slotKey = (placement: string, variantId: string) => JSON.stringify([placement, variantId]);

/** By placement and variant. Servers from before this was saved send nothing. */
function readPublishers(list: unknown): Map<string, { publisher: Publisher }> {
  const found = new Map<string, { publisher: Publisher }>();
  if (!Array.isArray(list)) return found;
  for (const raw of list as Array<{ placement?: unknown; variantId?: unknown; type?: unknown; userId?: unknown } | null>) {
    if (typeof raw?.placement !== 'string' || typeof raw.variantId !== 'string') continue;
    const key = slotKey(raw.placement, raw.variantId);
    if (raw.type === 'person' && typeof raw.userId === 'string') found.set(key, { publisher: { type: 'person', userId: raw.userId } });
    else if (raw.type === 'mcp' || raw.type === 'key') found.set(key, { publisher: { type: raw.type } });
  }
  return found;
}

/** "Published by Dana". Null when there's nothing to say, or `members` is needed and not loaded. */
export function publisherLabel(
  publisher: Publisher | undefined,
  me: string | null,
  members: Array<Pick<WorkspaceMember, 'userId' | 'name' | 'email'>> | null,
): string | null {
  if (!publisher) return null;
  if (publisher.type === 'mcp') return 'Published through MCP';
  if (publisher.type === 'key') return 'Published with an API key';
  if (publisher.userId === me) return 'Published by you';
  if (!members) return null;
  const member = members.find((m) => m.userId === publisher.userId);
  return member ? `Published by ${member.name || member.email}` : 'Published by someone who left the workspace';
}

/** The part of an SDK install the popover needs (see `SdkInstallReport`). */
export interface InstallSeen {
  placement: string;
  lastSeenAt: string;
}

/** Enough to see what's wrong. Fixing a theme color often fixes them all. */
const MAX_UNREADABLE = 3;

const DAY_MS = 24 * 60 * 60_000;

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function formatAge(iso: string | undefined, now: number): string | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

export interface PublishSummary {
  /** The live version of the variant being edited, or null if it was never published. */
  liveVersion: number | null;
  liveAge: string | null;
  publisher?: Publisher;
  /** The version this publish will create. */
  nextVersion: number;
  /** Distinct app installs that asked for a campaign with this flow in the last 24 hours. */
  recentInstalls: number;
}

/** Everything the popover shows, from the placement list and the SDK installs. Pure, for tests. */
export function summarizePublish(input: {
  placement: string;
  variantId: string;
  placements: PlacementSummary[] | null;
  installs: InstallSeen[];
  /** Every placement the flow is on. */
  reached: string[];
  now: number;
}): PublishSummary {
  const config = input.placements?.find((p) => p.placement === input.placement);
  const live = config?.variants.find((v) => v.id === input.variantId);
  return {
    liveVersion: live?.version ?? null,
    liveAge: formatAge(live?.updatedAt, input.now),
    ...(live?.publisher ? { publisher: live.publisher } : {}),
    nextVersion: (live?.version ?? 0) + 1,
    recentInstalls: input.installs.filter(
      (i) => input.reached.includes(i.placement) && input.now - Date.parse(i.lastSeenAt) <= DAY_MS,
    ).length,
  };
}

export interface PublishPopoverProps {
  placement: string;
  variantId: string;
  /** Null until loaded; an empty list means nothing is published in this workspace. */
  placements: PlacementSummary[] | null;
  installs: InstallSeen[];
  /** The campaigns this publish reaches. Null until loaded. */
  targets: PublishTargets | 'error' | null;
  /** Problems that block publishing (schema errors + broken connections). */
  issueCount: number;
  /** Text people can't see. A warning: it doesn't block publishing. */
  unreadable: UnreadableText[];
  publishing: boolean;
  /** The public URL apps fetch this placement from. */
  flowUrl: string;
  onOpen: () => void;
  onPublish: () => Promise<boolean>;
  onShowIssues: () => void;
  onShowText: (text: UnreadableText) => void;
  now?: () => number;
  /** Start open (tests and previews). */
  initialOpen?: boolean;
}

/**
 * Publish popover (DESIGN.md → Studio UX v2 → Popovers). Publishing changes what live apps
 * show (invariant 6), so the top-bar button opens this summary and the blue "Publish vN" in
 * it is the confirmation.
 */
export function PublishPopover({
  placement,
  variantId,
  placements,
  installs,
  targets,
  issueCount,
  unreadable,
  publishing,
  flowUrl,
  onOpen,
  onPublish,
  onShowIssues,
  onShowText,
  now = Date.now,
  initialOpen = false,
}: PublishPopoverProps) {
  const [open, setOpen] = useState(initialOpen);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const issuesRef = useRef<HTMLButtonElement>(null);

  const close = (refocus: boolean) => {
    setOpen(false);
    setCopied(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    (issueCount > 0 ? issuesRef.current : confirmRef.current)?.focus();
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
    };
    // Focus once per opening; issueCount changing while open must not steal focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const known = targets !== null && targets !== 'error' ? targets : null;
  const reached = known ? known.campaigns.map((c) => c.placement) : [placement];
  const summary = summarizePublish({ placement, variantId, placements, installs, reached, now: now() });

  const auth = useAuth();
  const me = auth.mode === 'session' ? auth.user.id : null;
  const workspaceId = auth.mode === 'session' ? auth.workspaceId : null;
  const [members, setMembers] = useState<WorkspaceMember[] | null>(null);
  const someoneElse = summary.publisher?.type === 'person' && summary.publisher.userId !== me;
  useEffect(() => {
    if (!open || !workspaceId || !someoneElse) return;
    let cancelled = false;
    // If this fails, the window leaves the name out.
    void fetchMembers(workspaceId).then((result) => {
      if (!cancelled) setMembers(result.ok ? result.members : null);
    });
    return () => {
      cancelled = true;
    };
  }, [open, workspaceId, someoneElse]);
  const publishedBy = publisherLabel(summary.publisher, me, members);

  // Publishing can change live apps, so people first see which ones.
  const blocked = issueCount > 0 || targets === null;

  const copyUrl = async () => {
    try {
      await navigator.clipboard.writeText(flowUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="publish-popover-root" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="publish-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={publishing}
        onClick={() => {
          if (open) return close(false);
          onOpen();
          setOpen(true);
        }}
      >
        {publishing ? 'Publishing…' : 'Publish'}
      </button>

      {open && (
        <div className="shell-popover publish-popover" role="dialog" aria-label="Publish">
          <div className="publish-popover-head">
            <span className="publish-popover-title">Publish</span>
          </div>

          <dl className="publish-facts">
            <div>
              <dt>Live now</dt>
              <dd className="tabular">
                {placements === null
                  ? 'Loading…'
                  : summary.liveVersion === null
                    ? 'Not published yet'
                    : `v${summary.liveVersion}${summary.liveAge ? ` · ${summary.liveAge}` : ''}`}
                {publishedBy && <span className="publish-by">{publishedBy}</span>}
              </dd>
            </div>
            <div>
              <dt>Reaches</dt>
              <dd className="tabular">
                {summary.recentInstalls === 0
                  ? 'No app has fetched it in the last 24 h'
                  : `${summary.recentInstalls} ${summary.recentInstalls === 1 ? 'app install' : 'app installs'} seen in the last 24 h`}
              </dd>
            </div>
            <div>
              <dt>Campaigns</dt>
              <dd>
                {targets === null && 'Loading…'}
                {targets === 'error' && 'Couldn’t load them. Close this and try again to see who gets this version.'}
                {known && (
                  <ul className="publish-campaigns">
                    {known.campaigns.map((c) => (
                      <li key={c.placement}>
                        {c.name}
                        <span>{c.live ? 'Live' : known.first ? 'Goes live for everyone' : 'Nobody gets it yet'}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          </dl>

          {issueCount > 0 && (
            <button
              ref={issuesRef}
              type="button"
              className="publish-warning"
              onClick={() => {
                close(false);
                onShowIssues();
              }}
            >
              <IconAlert size={13} />
              <span>
                {issueCount} {issueCount === 1 ? 'issue blocks' : 'issues block'} publishing. Show {issueCount === 1 ? 'it' : 'them'}
              </span>
            </button>
          )}

          {unreadable.length > 0 && (
            <div className="publish-unreadable">
              <p className="publish-note strong">Some text can’t be read. Its color is too close to what’s behind it.</p>
              <ul>
                {unreadable.slice(0, MAX_UNREADABLE).map((u) => (
                  <li key={`${u.mode}-${u.screenId}-${u.blockId}`}>
                    <button
                      type="button"
                      onClick={() => {
                        close(false);
                        onShowText(u);
                      }}
                    >
                      <span>{u.text}</span>
                      <span>
                        {u.screenName}, {u.mode} mode
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {unreadable.length > MAX_UNREADABLE && <p className="publish-note">And {unreadable.length - MAX_UNREADABLE} more.</p>}
            </div>
          )}

          {known?.first && (
            <p className="publish-note strong">This is the first flow in “{known.campaigns[0]!.name}”, so everyone there gets it as soon as you publish.</p>
          )}
          {known && !known.first && !known.campaigns.some((c) => c.live) && <p className="publish-note strong">Nobody gets this flow yet. After publishing, give it people in Campaigns.</p>}
          <p className="publish-note">
            Apps pick up the new version the next time they open the flow. Apps already showing it keep their copy until then.
          </p>

          <div className="publish-actions">
            <button type="button" className="ghost-btn publish-copy" onClick={() => void copyUrl()}>
              <IconCopy size={12} />
              <span aria-live="polite">{copied ? 'Copied' : 'Copy flow URL'}</span>
            </button>
            <button
              ref={confirmRef}
              type="button"
              className="publish-btn"
              disabled={blocked || publishing}
              onClick={async () => {
                const ok = await onPublish();
                if (ok) close(true);
              }}
            >
              {publishing ? 'Publishing…' : `Publish v${summary.nextVersion}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
