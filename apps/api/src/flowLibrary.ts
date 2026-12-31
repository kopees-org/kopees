import { FlowSchema, validateFlowGraph, type Flow, type PlacementConfig } from '@kopees/core';
import {
  buildFlowTemplate,
  type CreateDraftInput,
  type FlowDraftSummary,
  type CampaignsAdapter,
  type FlowLibraryAdapter,
  type PublishedInfo,
  type TrafficInput,
} from '@kopees/mcp';
import { Campaigns, type FlowLink } from './campaigns.js';
import { FlowTests } from './flowTests.js';
import { reachesUsers, type FlowRepository } from './store.js';
import { LiveWorkspaceService, type LiveWorkspaceState, type WorkspaceEvent } from './workspace.js';

/** The draft every workspace starts with. Workspaces from before the library have only this one. */
export const MAIN_DRAFT_ID = 'main';
export const MAX_DRAFTS = 200;

/** A part of the list. Without a limit, everything after the offset. */
export interface DraftRange {
  offset?: number;
  limit?: number;
}

export interface FlowLibraryIndex {
  currentId: string;
  /** `folder` is missing on flows that aren't in one. */
  drafts: Array<{ id: string; archived: boolean; updatedAt: string | null; folder?: string }>;
}

/** Where drafts are kept between restarts (Durable Object storage). Without it they live in memory. */
export interface DraftStorage {
  readIndex(): FlowLibraryIndex | undefined;
  writeIndex(index: FlowLibraryIndex): void;
  readDraft(id: string): LiveWorkspaceState | undefined;
  writeDraft(id: string, state: LiveWorkspaceState): void;
}

interface Entry {
  live: LiveWorkspaceService;
  archived: boolean;
  folder: string | null;
  updatedAt: string | null;
  /** The revision `updatedAt` belongs to, so read-only activity doesn't count as an edit. */
  revision: number;
}

/** A request the library refuses, with the HTTP status to answer. */
export class FlowLibraryError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = 'FlowLibraryError';
  }
}

/**
 * Every flow of one workspace. Each has its own draft and undo history (a LiveWorkspaceService).
 *
 * One draft is `current`: requests that don't name a draft (`?draft=<id>`) use it, so clients
 * from before the library keep working on the flow that's open.
 */
export class FlowLibrary implements FlowLibraryAdapter {
  private entries = new Map<string, Entry>();
  private currentId = MAIN_DRAFT_ID;
  /** Clients on "the current flow": they move along when another flow is opened. */
  private followers = new Set<(event: WorkspaceEvent) => void>();
  private busy = 0;
  /** Flows used on a second placement, as of the last `adoptPublished`. */
  private links: FlowLink[] = [];
  readonly tests: FlowTests;
  /** Placements with their names, audiences and results. */
  readonly overview: Campaigns;

  constructor(
    private readonly repo: FlowRepository,
    main: LiveWorkspaceService = new LiveWorkspaceService(repo),
    private readonly storage?: DraftStorage,
  ) {
    this.tests = new FlowTests(repo);
    this.overview = new Campaigns(repo, this.tests);
    const index = storage?.readIndex();
    const known = new Map(index?.drafts.map((d) => [d.id, d]));
    this.add(MAIN_DRAFT_ID, main, known.get(MAIN_DRAFT_ID));
    for (const saved of known.values()) {
      if (saved.id === MAIN_DRAFT_ID) continue;
      const state = storage?.readDraft(saved.id);
      if (state) this.add(saved.id, new LiveWorkspaceService(repo, undefined, state), saved);
    }
    if (index && this.entries.has(index.currentId)) this.currentId = index.currentId;
  }

  /** The draft used when a request doesn't name one. */
  get current(): LiveWorkspaceService {
    return this.entries.get(this.currentId)!.live;
  }

  async draft(draftId: string): Promise<LiveWorkspaceService> {
    return (await this.entry(draftId)).live;
  }

  async list(): Promise<FlowDraftSummary[]> {
    return (await this.page()).drafts;
  }

  async page(range: DraftRange = {}): Promise<{ drafts: FlowDraftSummary[]; total: number }> {
    const { drafts, total } = await this.read(range);
    return { drafts: drafts.map(({ flow: _flow, ...summary }) => summary), total };
  }

  /** With each draft's flow, which Studio's cards draw. */
  async pageWithFlows(range: DraftRange = {}): Promise<{ drafts: Array<FlowDraftSummary & { flow: Flow }>; total: number }> {
    const { drafts, total } = await this.read(range);
    return { drafts: drafts.map((draft) => ({ ...draft, flow: structuredClone(draft.flow) })), total };
  }

  /** Current first, then newest. The flows are the library's own: copy them before they leave it. */
  private async read({ offset = 0, limit }: DraftRange): Promise<{ drafts: Array<FlowDraftSummary & { flow: Flow }>; total: number }> {
    const published = await this.adoptPublished();
    const inTests = new Set(
      (await this.repo.listTests())
        .filter((t) => !t.endedAt)
        .flatMap((t) => t.variants.filter((v) => v.share > 0).map((v) => slotOf(t.placement, v.id))),
    );
    const usesOf = (home: string) =>
      this.slotsShowing(home).flatMap(({ placement, variantId }) => {
        const slot = slotOf(placement, variantId);
        const info = published.get(slot);
        return info ? [{ placement, variantId, live: reachesUsers(info) || inTests.has(slot) }] : [];
      });
    const drafts = [...this.entries]
      .map(([draftId, entry]) => {
        const flow = entry.live.exportState().present;
        const live = published.get(slotOf(flow.placement, flow.variantId));
        return {
          draftId,
          name: flow.name,
          placement: flow.placement,
          variantId: flow.variantId,
          screenCount: flow.screens.length,
          current: draftId === this.currentId,
          archived: entry.archived,
          folder: entry.folder,
          updatedAt: entry.updatedAt,
          published: live ? publishedInfo(live) : null,
          unpublishedChanges: !live || !sameContent(flow, live.flow),
          uses: usesOf(slotOfFlow(flow)),
          flow,
        };
      })
      .sort(
        (a, b) =>
          Number(b.current) - Number(a.current) ||
          (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '') ||
          a.draftId.localeCompare(b.draftId),
      );
    return { drafts: drafts.slice(offset, limit === undefined ? undefined : offset + limit), total: drafts.length };
  }

  async create(input: CreateDraftInput = {}): Promise<FlowDraftSummary> {
    const published = await this.adoptPublished();
    if (this.entries.size >= MAX_DRAFTS) throw new FlowLibraryError(`A workspace can hold ${MAX_DRAFTS} flows`, 409);
    const source = input.copyOf ? (await this.entry(input.copyOf)).live.exportState().present : undefined;
    const base = input.flow ?? source ?? buildFlowTemplate('blank');
    const placement = input.placement ?? source?.placement ?? this.current.exportState().present.placement;

    const taken = new Set([...published.keys(), ...this.slotsExcept()]);
    const id = `flow_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const flow: Flow = {
      ...structuredClone(base),
      id,
      name: input.name ?? (source ? `${source.name} copy`.slice(0, 100) : 'Untitled flow'),
      placement,
      // Its own slot, so publishing it never overwrites another flow.
      variantId: freeVariant(placement, taken),
      version: 1,
      updatedAt: undefined,
    };
    const folder = input.folder ?? (input.copyOf ? this.entries.get(input.copyOf)?.folder : null);
    this.addFlow(id, flow, new Date().toISOString());
    if (folder) await this.setFolder(id, folder);
    if (input.open) await this.open(id, input.actor);
    return this.summaryOf(id);
  }

  async open(draftId: string, actor = 'mcp-agent'): Promise<FlowDraftSummary> {
    const entry = await this.entry(draftId);
    if (entry.archived) throw new FlowLibraryError('This flow is archived. Restore it first.', 409);
    if (draftId !== this.currentId) {
      // The agent's edits stream to the Studio that shows its draft: don't swap it mid-turn.
      if (this.busy > 0) throw new FlowLibraryError('The Studio agent is editing. Open another flow when it finishes.', 409);
      const previous = this.current;
      this.currentId = draftId;
      this.saveIndex();
      const snapshot = await entry.live.getSnapshot();
      for (const follower of this.followers) {
        previous.unsubscribe(follower);
        entry.live.subscribe(follower);
        try {
          follower({ type: 'workspace_updated', source: 'mcp', actor, summary: `Opened “${snapshot.flow.name}”`, snapshot });
        } catch {
          // Ignore broken subscriber streams; cleanup runs on stream cancel
        }
      }
      this.notify({ type: 'flow_opened', draftId, name: snapshot.flow.name, actor });
    }
    return this.summaryOf(draftId);
  }

  async rename(draftId: string, name: string, actor?: string): Promise<FlowDraftSummary> {
    const { live } = await this.entry(draftId);
    await live.commitFlow({ ...live.exportState().present, name }, { summary: `Renamed the flow to “${name}”`, actor });
    return this.summaryOf(draftId);
  }

  /** Archiving hides a flow and keeps its draft, versions and analytics. It can be restored. */
  async setArchived(draftId: string, archived: boolean): Promise<FlowDraftSummary> {
    const entry = await this.entry(draftId);
    if (archived) {
      if (draftId === this.currentId) throw new FlowLibraryError('This flow is open. Open another one first.', 409);
      const published = await this.adoptPublished();
      for (const { placement, variantId } of this.slotsShowing(slotOfFlow(entry.live.exportState().present))) {
        const info = published.get(slotOf(placement, variantId));
        if (info && reachesUsers(info)) throw new FlowLibraryError('Apps are showing this flow. Stop its traffic first.', 409);
        const [test] = await this.tests.using(placement, variantId);
        if (test) throw new FlowLibraryError(`This flow is in the campaign “${test.name}”. End the campaign first.`, 409);
      }
    }
    entry.archived = archived;
    this.saveIndex();
    return this.summaryOf(draftId);
  }

  /**
   * Keeps a flow in a folder, or in none. A folder is only a name on its flows, so it exists while
   * it has one. "brand a" joins an existing "Brand A".
   */
  async setFolder(draftId: string, folder: string | null): Promise<FlowDraftSummary> {
    const entry = await this.entry(draftId);
    entry.folder = folder ? (this.folderLike(folder) ?? folder) : null;
    this.saveIndex();
    return this.summaryOf(draftId);
  }

  /** Renames a folder on all its flows, archived ones included. An existing name merges the two. */
  renameFolder(from: string, to: string): void {
    const inside = [...this.entries.values()].filter((e) => e.folder === from);
    if (inside.length === 0) throw new FlowLibraryError(`No folder “${from}” in this workspace`, 404);
    const name = this.folderLike(to, from) ?? to;
    for (const entry of inside) entry.folder = name;
    this.saveIndex();
  }

  private folderLike(name: string, except?: string): string | undefined {
    const folders = [...this.entries.values()].map((e) => e.folder);
    return folders.find((f): f is string => f !== null && f !== except && f.toLowerCase() === name.toLowerCase());
  }

  /**
   * Makes a flow available on a placement and returns its variant there. It gets no users until
   * someone gives it a share, unless it's the first flow there: that one gets everyone.
   *
   * A flow that was never published moves to the placement and is published. One that was is
   * linked, so publishing it later updates both. Safe to repeat.
   */
  async addToPlacement(draftId: string, placement: string, by = 'studio'): Promise<{ variantId: string; config: PlacementConfig }> {
    const published = await this.adoptPublished();
    const entry = await this.entry(draftId);
    if (entry.archived) throw new FlowLibraryError('This flow is archived. Restore it first.', 409);
    const flow = entry.live.exportState().present;
    const home = published.get(slotOfFlow(flow));

    if (!home) {
      const parsed = FlowSchema.safeParse(flow);
      const [issue] = parsed.success ? validateFlowGraph(parsed.data) : [{ message: 'Some of its content isn’t valid.' }];
      if (issue) throw new FlowLibraryError(`“${flow.name}” can’t be published yet. ${issue.message}`, 400);
      const { variantId } = await entry.live.publishOta(flow, placement, 'studio', by);
      return { variantId, config: (await this.repo.getPlacement(placement))! };
    }

    const known = this.slotsShowing(slotOfFlow(flow)).find((s) => s.placement === placement);
    const variantId = known?.variantId ?? freeVariant(placement, new Set([...published.keys(), ...this.slotsExcept()]));
    if (!known) {
      // The link goes first: without it, the published copy would look like another flow.
      const link: FlowLink = { placement, variantId, home: { placement: flow.placement, variantId: flow.variantId } };
      await this.repo.saveLink(link);
      this.links.push(link);
    }
    const config = published.has(slotOf(placement, variantId))
      ? (await this.repo.getPlacement(placement))!
      : await this.repo.saveFlow(placement, home.flow, variantId, undefined, by);
    return { variantId, config };
  }

  async setTraffic(placement: string, traffic: TrafficInput): Promise<void> {
    await this.tests.setTraffic(placement, traffic);
  }

  readonly campaigns: CampaignsAdapter = {
    list: () => this.tests.list(),
    start: (input) => this.tests.start({ ...input, platform: input.platform ?? 'all', goal: input.goal ?? { type: 'completed' } }),
    setPaused: (id, paused) => this.tests.setPaused(id, paused),
    setShares: (id, shares) => this.tests.setShares(id, shares),
    reorder: (placement, ids) => this.tests.reorder(placement, ids),
    end: (id, winner) => this.tests.end(id, winner),
  };

  /** Follows the current flow, across `open`. Returns the unsubscribe function. */
  followCurrent(listener: (event: WorkspaceEvent) => void): () => void {
    this.followers.add(listener);
    this.current.subscribe(listener);
    return () => {
      this.followers.delete(listener);
      for (const { live } of this.entries.values()) live.unsubscribe(listener);
    };
  }

  /** Keeps the current flow in place until the returned function is called (a running agent turn). */
  hold(): () => void {
    this.busy += 1;
    let released = false;
    return () => {
      if (!released) this.busy -= 1;
      released = true;
    };
  }

  notify(event: Extract<WorkspaceEvent, { type: 'sdk_heartbeat' | 'flow_opened' }>): void {
    for (const { live } of this.entries.values()) live.notify(event);
  }

  getSubscriberCount(): number {
    return [...this.entries.values()].reduce((sum, { live }) => sum + live.getSubscriberCount(), 0);
  }

  private async entry(draftId: string): Promise<Entry> {
    if (!this.entries.has(draftId)) await this.adoptPublished();
    const entry = this.entries.get(draftId);
    if (!entry) throw new FlowLibraryError(`No flow with draftId "${draftId}" in this workspace`, 404);
    return entry;
  }

  private async summaryOf(draftId: string): Promise<FlowDraftSummary> {
    return (await this.list()).find((d) => d.draftId === draftId)!;
  }

  /**
   * Gives every published flow without a draft one, starting from its published version: flows
   * published before the library existed, or straight through the API. Returns what's published.
   */
  private async adoptPublished(): Promise<Map<string, PublishedInfo & { flow: Flow }>> {
    const [placements, links] = await Promise.all([this.repo.listPlacements(), this.repo.listLinks()]);
    this.links = links;
    const drafted = this.slotsExcept();
    const published = new Map<string, PublishedInfo & { flow: Flow }>();
    for (const { placement, variants } of placements) {
      for (const { id: variantId, weight, platformWeights, flow } of variants) {
        const slot = slotOf(placement, variantId);
        published.set(slot, {
          version: flow.version,
          weight,
          ...(platformWeights ? { platformWeights } : {}),
          updatedAt: flow.updatedAt,
          flow,
        });
        const draftId = `published:${slot}`;
        if (!drafted.has(slot) && !this.entries.has(draftId)) this.addFlow(draftId, flow, flow.updatedAt ?? null);
      }
    }
    await this.separate(published);
    return published;
  }

  /** The slots a draft can't take: those of every other draft, and the linked ones. */
  private slotsExcept(id?: string): Set<string> {
    const others = [...this.entries].filter(([other]) => other !== id);
    return new Set([
      ...others.map(([, { live }]) => slotOfFlow(live.exportState().present)),
      ...this.links.map((l) => slotOf(l.placement, l.variantId)),
    ]);
  }

  /** A flow's own slot, then the ones linked to it. */
  private slotsShowing(home: string): Array<{ placement: string; variantId: string }> {
    const [placement, variantId] = home.split('/').map(decodeURIComponent) as [string, string];
    return [{ placement, variantId }, ...this.links.filter((l) => slotOf(l.home.placement, l.home.variantId) === home)];
  }

  /**
   * Keeps a draft off another flow's slot, whatever edit moves it there (a tool changing the
   * placement or variant, an old copy of the flow, undo). Otherwise publishing one replaces the other.
   */
  private keepSlot(id: string, next: Flow): Flow | Promise<Flow> {
    const { live } = this.entries.get(id)!;
    // Most edits don't move the flow, and this runs on each of them.
    const slot = slotOfFlow(next);
    if (slot === slotOfFlow(live.exportState().present) && !this.slotsExcept(id).has(slot)) return next;
    return this.adoptPublished().then(() => {
      const own = live.exportState().present;
      const taken = this.slotsExcept(id);
      if (!taken.has(slotOfFlow(next))) return next;
      if (next.placement === own.placement && !taken.has(slotOfFlow(own))) return { ...next, variantId: own.variantId };
      return { ...next, variantId: freeVariant(next.placement, taken) };
    });
  }

  /** The flow as this draft publishes it. A copy from before the draft moved has an old variant. */
  async inOwnSlot(draftId: string, flow: Flow): Promise<Flow> {
    await this.adoptPublished();
    const own = (await this.entry(draftId)).live.exportState().present;
    return own.placement === flow.placement ? { ...flow, variantId: own.variantId } : this.keepSlot(draftId, flow);
  }

  /** Separates drafts that share a slot, from before `keepSlot`. The one that's published there keeps it. */
  private async separate(published: Map<string, { flow: Flow }>): Promise<void> {
    const owners = new Map<string, LiveWorkspaceService>();
    const moving: LiveWorkspaceService[] = [];
    for (const { live } of this.entries.values()) {
      const flow = live.exportState().present;
      const slot = slotOfFlow(flow);
      const owner = owners.get(slot);
      const there = published.get(slot)?.flow;
      const match = (f: Flow) => (there ? Number(f.id === there.id) * 2 + Number(f.name === there.name) + Number(sameContent(f, there)) * 4 : 0);
      const wins = owner !== undefined && match(flow) > match(owner.exportState().present);
      if (!owner || wins) owners.set(slot, live);
      if (owner) moving.push(wins ? owner : live);
    }
    for (const live of moving) {
      const { placement } = live.exportState().present;
      await live.moveToVariant(freeVariant(placement, new Set([...published.keys(), ...this.slotsExcept()])));
    }
  }

  private addFlow(id: string, flow: Flow, updatedAt: string | null): void {
    const state = new LiveWorkspaceService(this.repo, flow).exportState();
    // Studio ignores a snapshot at revision 1 (an untouched workspace), so these start at 2.
    const live = new LiveWorkspaceService(this.repo, undefined, { ...state, revision: 2 });
    this.add(id, live, { archived: false, updatedAt });
    this.storage?.writeDraft(id, live.exportState());
    this.saveIndex();
  }

  private add(id: string, live: LiveWorkspaceService, saved?: Omit<FlowLibraryIndex['drafts'][number], 'id'>): void {
    const entry: Entry = {
      live,
      archived: saved?.archived ?? false,
      folder: saved?.folder ?? null,
      updatedAt: saved?.updatedAt ?? null,
      revision: live.exportState().revision,
    };
    live.draftId = id;
    this.entries.set(id, entry);
    live.setSlotGuard((next) => this.keepSlot(id, next));
    live.setChangeHandler(() => {
      const state = live.exportState();
      this.storage?.writeDraft(id, state);
      if (state.revision === entry.revision) return;
      entry.revision = state.revision;
      entry.updatedAt = new Date().toISOString();
      this.saveIndex();
    });
  }

  private saveIndex(): void {
    this.storage?.writeIndex({
      currentId: this.currentId,
      drafts: [...this.entries].map(([id, { archived, updatedAt, folder }]) => ({ id, archived, updatedAt, ...(folder ? { folder } : {}) })),
    });
  }
}

function publishedInfo({ flow: _flow, ...info }: PublishedInfo & { flow: Flow }): PublishedInfo {
  return info;
}

/** True when two flows show the same thing: publishing only stamps the version and time. */
export function sameContent(a: Flow, b: Flow): boolean {
  const content = (flow: Flow) => {
    const parsed = FlowSchema.safeParse(flow);
    return JSON.stringify({ ...(parsed.success ? parsed.data : flow), version: 0, updatedAt: '' }, (_key, v: unknown) =>
      // Sorted keys, so the same content always reads the same.
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)))
        : v,
    );
  };
  return content(a) === content(b);
}

/** Where a flow is published: a variant of a placement. Encoded, so names can't run together. */
function slotOf(placement: string, variantId: string): string {
  return `${encodeURIComponent(placement)}/${encodeURIComponent(variantId)}`;
}

const slotOfFlow = ({ placement, variantId }: Flow): string => slotOf(placement, variantId);

function freeVariant(placement: string, taken: ReadonlySet<string>): string {
  if (!taken.has(slotOf(placement, 'control'))) return 'control';
  let n = 2;
  while (taken.has(slotOf(placement, `flow_${n}`))) n += 1;
  return `flow_${n}`;
}
