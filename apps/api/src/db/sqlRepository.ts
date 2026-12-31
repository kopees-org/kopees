import { DEMO_FLOW, type AnalyticsEvent, type CampaignRule, type Flow, type PlacementConfig } from '@kopees/core';
import {
  INSTALL_RETENTION_MS,
  applyHeartbeat,
  installKeyOf,
  type SdkHeartbeat,
  type SdkInstall,
} from '../sdkHealth.js';
import {
  applyTraffic,
  publishedShare,
  type DeletedPerson,
  type FlowRepository,
  type TrafficSplit,
  type VariantFunnel,
  TrafficError,
  withCampaigns,
  type PublishedBy,
} from '../store.js';
import type { CampaignName, FlowLink } from '../campaigns.js';
import type { FlowTest } from '../flowTests.js';
import { MAX_DAILY_VERSIONS, attributeEvents, buildFunnel, type CampaignCount, countedAs, dayOf, funnelHits, type DailyCount, type FlowVersion, type FunnelCount, type FunnelPlatform, type PlacementChange } from '../funnel.js';
import type { SqlDatabase, SqlStatement } from './sql.js';

/** Raw analytics events older than this are pruned when new events arrive. */
const DEFAULT_EVENT_RETENTION_DAYS = 90;
/** Two publishes of the same variant at once both try to claim the next version: retry the loser. */
const PUBLISH_ATTEMPTS = 3;

interface VariantRow {
  placement: string;
  variant_id: string;
  weight: number;
  ios_weight: number | null;
  android_weight: number | null;
  flow_json: string;
  campaigns_json: string | null;
}

const VARIANT_COLUMNS = `v.placement, v.variant_id, v.weight, v.ios_weight, v.android_weight, v.flow_json,
  (SELECT rules_json FROM placement_campaigns c WHERE c.workspace_id = v.workspace_id AND c.placement = v.placement) AS campaigns_json`;

interface InstallRow {
  install_key: string;
  placement: string;
  sdk: string;
  platform: string;
  os_version: string | null;
  app_version: string | null;
  key_prefix: string | null;
  first_seen_at: string;
  last_seen_at: string;
  last_fetch_at: string | null;
  last_event_at: string | null;
  last_status: number | null;
  flow_version: number | null;
  variant_id: string | null;
}

const INSTALL_COLUMNS =
  'install_key, placement, sdk, platform, os_version, app_version, key_prefix, first_seen_at, last_seen_at, last_fetch_at, last_event_at, last_status, flow_version, variant_id';

export interface SqlFlowRepositoryOptions {
  /** Seed the demo flow when the workspace has no placements yet (self-hosting and dev). */
  seedDemo?: boolean;
  eventRetentionDays?: number;
  /** Recorded in flow_versions.created_by and the audit log. */
  actor?: string;
}

/** A count as it's read: null when it's from before flow versions were counted. */
type WithNulls<T extends { flowVersion?: number }> = Omit<T, 'flowVersion'> & { flowVersion: number | null };

/** Steps whose own event is stored under the step's name. */
const STORED_AS_THEMSELVES: ReadonlySet<string> = new Set(['flow_started', 'screen_viewed', 'flow_completed', 'notifications_allowed', 'notifications_denied']);

/**
 * FlowRepository on SQL (Cloudflare D1 in production, SQLite on Node), scoped to one
 * workspace. Every query filters by workspace_id, so workspaces can't see each other's data.
 * Schema: apps/api/migrations.
 */
export class SqlFlowRepository implements FlowRepository {
  private constructor(
    private readonly db: SqlDatabase,
    private readonly workspaceId: string,
    private readonly options: SqlFlowRepositoryOptions,
  ) {}

  /** The workspace row must exist (the migrations create `default`). */
  static async open(
    db: SqlDatabase,
    workspaceId: string,
    options: SqlFlowRepositoryOptions = {},
  ): Promise<SqlFlowRepository> {
    const repo = new SqlFlowRepository(db, workspaceId, options);
    if (options.seedDemo) await repo.seedDemoIfEmpty();
    return repo;
  }

  async getPlacement(placement: string): Promise<PlacementConfig | undefined> {
    // rowid = creation order. Weighted bucketing walks variants in order, so it must be stable.
    const { results } = await this.db
      .prepare(
        `SELECT ${VARIANT_COLUMNS} FROM placement_variants v WHERE workspace_id = ? AND placement = ? ORDER BY v.rowid`,
      )
      .bind(this.workspaceId, placement)
      .all<VariantRow>();
    return toConfigs(results)[0];
  }

  async listPlacements(): Promise<PlacementConfig[]> {
    // One query for every placement and variant, grouped in memory (no N+1).
    const { results } = await this.db
      .prepare(
        `SELECT ${VARIANT_COLUMNS} FROM placement_variants v WHERE workspace_id = ? ORDER BY v.placement, v.rowid`,
      )
      .bind(this.workspaceId)
      .all<VariantRow>();
    return toConfigs(results);
  }

  async saveFlow(
    placement: string,
    flow: Flow,
    variantId = flow.variantId,
    weight?: number,
    by?: string,
  ): Promise<PlacementConfig> {
    for (let attempt = 1; ; attempt += 1) {
      const variants = (await this.getPlacement(placement))?.variants;
      const prev = variants?.find((v) => v.id === variantId);
      const updated: Flow = {
        ...flow,
        placement,
        variantId,
        version: (prev?.flow.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      try {
        await this.db.batch(this.writeVersion(updated, weight ?? publishedShare(variants, variantId), 'publish', by));
        break;
      } catch (err) {
        // flow_versions' primary key rejects a second write of the same version.
        if (attempt >= PUBLISH_ATTEMPTS || !isUniqueViolation(err)) throw err;
      }
    }
    return (await this.getPlacement(placement))!;
  }

  async setTraffic(placement: string, traffic: TrafficSplit): Promise<PlacementConfig> {
    const existing = await this.getPlacement(placement);
    const variants = applyTraffic(existing?.variants ?? [], traffic);
    const update = this.db.prepare(
      'UPDATE placement_variants SET weight = ?, ios_weight = ?, android_weight = ? WHERE workspace_id = ? AND placement = ? AND variant_id = ?',
    );
    await this.db.batch([
      ...variants.map((v) =>
        update.bind(v.weight, v.platformWeights?.ios ?? null, v.platformWeights?.android ?? null, this.workspaceId, placement, v.id),
      ),
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
        .bind(this.workspaceId, this.options.actor ?? 'system', 'flow.traffic', placement, JSON.stringify(traffic)),
    ]);
    return { ...existing, placement, variants };
  }

  async setCampaigns(placement: string, campaigns: CampaignRule[]): Promise<PlacementConfig> {
    const existing = await this.getPlacement(placement);
    if (!existing) throw new TrafficError('Nothing is published on this placement', 404);
    const rules = JSON.stringify(campaigns);
    await this.db.batch([
      this.db
        .prepare(
          'INSERT INTO placement_campaigns (workspace_id, placement, rules_json) VALUES (?, ?, ?) ON CONFLICT (workspace_id, placement) DO UPDATE SET rules_json = excluded.rules_json',
        )
        .bind(this.workspaceId, placement, rules),
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
        .bind(this.workspaceId, this.options.actor ?? 'system', 'flow.campaigns', placement, rules),
    ]);
    return withCampaigns(existing, campaigns);
  }

  async recordEvents(received: AnalyticsEvent[], platform: FunnelPlatform = 'other', receivedAt = Date.now(), appVersion?: string): Promise<AnalyticsEvent[]> {
    if (received.length === 0) return [];
    const names = [...new Set(received.map((e) => e.placement))];
    const configs = (await Promise.all(names.map((name) => this.getPlacement(name)))).flatMap((c) => c ?? []);
    const batch = await attributeEvents(received, configs, platform, async (placement) => {
      const tests = await this.listTests();
      return new Set(tests.filter((t) => t.placement === placement && !t.endedAt).map((t) => t.id));
    });
    // Counts a person unless one of the stored events already did.
    const isNew = `WHERE NOT EXISTS (
          SELECT 1 FROM events
           WHERE workspace_id = ?1 AND placement = ?2 AND variant_id = ?3 AND event = ?4
             AND (?5 = '' OR screen_id = ?5) AND user_id = ?7)
       ON CONFLICT DO UPDATE SET users = users + 1`;
    const count = this.db.prepare(
      `INSERT INTO funnel_counts (workspace_id, placement, variant_id, event, screen_id, platform, users)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, 1 ${isNew}`,
    );
    const countDay = this.db.prepare(
      `INSERT INTO funnel_daily (workspace_id, placement, variant_id, event, screen_id, platform, day, app_version, flow_version, users)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?8, ?9, ?10, 1 ${isNew}`,
    );
    // A time counts when the person first reaches its step: the end, or the first screen.
    const countTime = this.db.prepare(
      `INSERT INTO funnel_daily (workspace_id, placement, variant_id, event, screen_id, platform, day, app_version, flow_version, users)
       SELECT ?1, ?2, ?3, ?8, ?4, ?5, ?7, ?11, ?12, 1
        WHERE NOT EXISTS (
          SELECT 1 FROM events
           WHERE workspace_id = ?1 AND placement = ?2 AND variant_id = ?3 AND event = ?9 AND (?10 = '' OR screen_id = ?10) AND user_id = ?6)
       ON CONFLICT DO UPDATE SET users = users + 1`,
    );
    const countCampaign = this.db.prepare(
      `INSERT INTO campaign_counts (workspace_id, placement, variant_id, event, screen_id, platform, campaign_id, flow_version, users)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?8, ?9, 1 ${isNew.replace('user_id = ?7', 'user_id = ?7 AND campaign_id = ?8')}`,
    );
    const today = dayOf(receivedAt);
    const versionOn = await this.versionsFor(names, today, appVersion);
    const insert = this.db.prepare(
      'INSERT INTO events (workspace_id, placement, variant_id, event, screen_id, user_id, occurred_at, campaign_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const retentionMs = (this.options.eventRetentionDays ?? DEFAULT_EVENT_RETENTION_DAYS) * 86_400_000;
    // Repeats inside this batch aren't stored yet when they're checked, so drop them here.
    const reached = funnelHits(batch, configs);
    // Only the first time a step appears in this batch counts, with its version, and with or without a time.
    const firsts = new Map<string, (typeof reached)[number]>();
    for (const hit of reached) {
      const key = JSON.stringify([hit.placement, hit.variantId, hit.userId, hit.event, hit.screenId]);
      if (!firsts.has(key)) firsts.set(key, hit);
    }
    const campaignHits = new Map<string, (typeof reached)[number] & { campaignId: string }>();
    for (const hit of reached) {
      const { campaignId } = hit;
      if (!campaignId) continue;
      const key = JSON.stringify([hit.placement, hit.variantId, hit.userId, hit.event, hit.screenId, campaignId]);
      if (!campaignHits.has(key)) campaignHits.set(key, { ...hit, campaignId });
    }
    await this.db.batch([
      ...[...firsts.values()].flatMap((h) => {
        const values = [this.workspaceId, h.placement, h.variantId, h.event, h.screenId, platform, h.userId];
        return [count.bind(...values), countDay.bind(...values, today, versionOn(h.placement), h.flowVersion)];
      }),
      ...[...firsts.values()].flatMap(({ timed, ...h }) =>
        timed ? [countTime.bind(this.workspaceId, h.placement, h.variantId, timed.range, platform, h.userId, today, timed.event, h.event, h.screenId, versionOn(h.placement), h.flowVersion)] : [],
      ),
      ...[...campaignHits.values()].map((h) =>
        countCampaign.bind(this.workspaceId, h.placement, h.variantId, h.event, h.screenId, platform, h.userId, h.campaignId, h.flowVersion),
      ),
      // Stored under the name it counts as, which is what `isNew` looks for.
      ...batch.map((e) =>
        insert.bind(this.workspaceId, e.placement, e.variantId, countedAs(e) ?? e.event, e.screenId ?? null, e.userId, e.timestamp, e.campaignId ?? null),
      ),
      // Steps that arrive inside other events are stored on their own, for `isNew` too.
      ...reached
        .filter((h) => !STORED_AS_THEMSELVES.has(h.event))
        .map((h) => insert.bind(this.workspaceId, h.placement, h.variantId, h.event, h.screenId, h.userId, h.timestamp, h.campaignId ?? null)),
      this.db.prepare('DELETE FROM events WHERE occurred_at < ?').bind(Date.now() - retentionMs),
    ]);
    return batch;
  }

  /** The version to count on each placement: empty once a day has MAX_DAILY_VERSIONS others. */
  private async versionsFor(placements: string[], day: string, appVersion?: string): Promise<(placement: string) => string> {
    if (!appVersion) return () => '';
    const full = new Set<string>();
    for (const placement of placements) {
      const { results } = await this.db
        .prepare("SELECT DISTINCT app_version AS version FROM funnel_daily WHERE workspace_id = ? AND placement = ? AND day = ? AND app_version <> ''")
        .bind(this.workspaceId, placement, day)
        .all<{ version: string }>();
      if (results.length >= MAX_DAILY_VERSIONS && !results.some((r) => r.version === appVersion)) full.add(placement);
    }
    return (placement) => (full.has(placement) ? '' : appVersion);
  }

  async deleteRawEvents(): Promise<void> {
    await this.db.batch([
      this.db.prepare('DELETE FROM events WHERE workspace_id = ?').bind(this.workspaceId),
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
        .bind(this.workspaceId, this.options.actor ?? 'system', 'events.delete', 'raw_events', null),
    ]);
  }

  async deletePerson(userId: string): Promise<DeletedPerson> {
    const found = await this.db.prepare('SELECT 1 FROM events WHERE workspace_id = ? AND user_id = ? LIMIT 1').bind(this.workspaceId, userId).first();
    await this.db.batch([
      this.db.prepare('DELETE FROM events WHERE workspace_id = ? AND user_id = ?').bind(this.workspaceId, userId),
      // Without the id: the log would keep what was just deleted.
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
        .bind(this.workspaceId, this.options.actor ?? 'system', 'events.delete', 'person', null),
    ]);
    return { found: found !== null, pendingUntil: null };
  }

  async getFunnel(placement: string, platform?: FunnelPlatform): Promise<VariantFunnel[]> {
    const config = await this.getPlacement(placement);
    if (!config) return [];
    const { results } = await this.db
      .prepare(
        `SELECT placement, variant_id AS variantId, event, screen_id AS screenId, platform, users
           FROM funnel_counts WHERE workspace_id = ? AND placement = ?`,
      )
      .bind(this.workspaceId, placement)
      .all<FunnelCount>();
    return buildFunnel(config, results, platform);
  }

  async getCampaignFunnel(placement: string, campaignId: string): Promise<VariantFunnel[]> {
    const config = await this.getPlacement(placement);
    return config ? buildFunnel(config, await this.getCampaignCounts(placement, campaignId)) : [];
  }

  async getCampaignCounts(placement: string, campaignId: string): Promise<CampaignCount[]> {
    const { results } = await this.db
      .prepare(
        `SELECT campaign_id AS campaignId, placement, variant_id AS variantId, event, screen_id AS screenId, platform, flow_version AS flowVersion, users
           FROM campaign_counts WHERE workspace_id = ? AND campaign_id = ? AND placement = ?`,
      )
      .bind(this.workspaceId, campaignId, placement)
      .all<WithNulls<CampaignCount>>();
    return results.map(({ flowVersion, ...count }) => (flowVersion === null ? count : { ...count, flowVersion }));
  }

  /** From the raw events, which are kept longer than two months unless `eventRetentionDays` says otherwise. */
  async countPeople(month: string): Promise<number> {
    const [year, number] = month.split('-').map(Number) as [number, number];
    const row = await this.db
      .prepare("SELECT COUNT(DISTINCT user_id) AS n FROM events WHERE workspace_id = ? AND event = 'flow_started' AND occurred_at >= ? AND occurred_at < ?")
      .bind(this.workspaceId, Date.UTC(year, number - 1, 1), Date.UTC(year, number, 1))
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  getDaily(placement: string, from: string, to: string): Promise<DailyCount[]> {
    return this.dailyWhere('placement = ? AND day BETWEEN ? AND ?', placement, from, to);
  }

  getDailyOfAll(from: string, to: string): Promise<DailyCount[]> {
    return this.dailyWhere('day BETWEEN ? AND ?', from, to);
  }

  private async dailyWhere(condition: string, ...values: string[]): Promise<DailyCount[]> {
    const { results } = await this.db
      .prepare(
        `SELECT placement, day, variant_id AS variantId, event, screen_id AS screenId, platform, app_version AS appVersion, flow_version AS flowVersion, users
           FROM funnel_daily WHERE workspace_id = ? AND ${condition}`,
      )
      .bind(this.workspaceId, ...values)
      .all<WithNulls<DailyCount>>();
    return results.map(({ appVersion, flowVersion, ...count }) => ({ ...count, ...(appVersion ? { appVersion } : {}), ...(flowVersion === null ? {} : { flowVersion }) }));
  }

  async listPublishers(): Promise<PublishedBy[]> {
    const { results } = await this.db
      .prepare(
        `SELECT p.placement, p.variant_id AS variantId, v.created_by AS by
           FROM placement_variants p
           JOIN flow_versions v ON v.workspace_id = p.workspace_id AND v.placement = p.placement
                               AND v.variant_id = p.variant_id AND v.version = p.version
          WHERE p.workspace_id = ? AND v.created_by IS NOT NULL`,
      )
      .bind(this.workspaceId)
      .all<PublishedBy>();
    return results;
  }

  /** Read from the audit log, which also has the changes from before this was shown. */
  async listChanges(placement: string, from: string, to: string): Promise<PlacementChange[]> {
    const { results } = await this.db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day, action, target, MAX(json_extract(metadata_json, '$.version')) AS version
           FROM audit_log
          WHERE workspace_id = ?1 AND substr(created_at, 1, 10) BETWEEN ?3 AND ?4
            AND ((action IN ('flow.traffic', 'flow.campaigns') AND target = ?2)
              OR (action = 'flow.publish' AND substr(target, 1, length(?2) + 1) = ?2 || '/'))
          GROUP BY 1, 2, 3 ORDER BY MIN(id)`,
      )
      .bind(this.workspaceId, placement, from, to)
      .all<{ day: string; action: string; target: string; version: number | null }>();
    return results.map(({ day, action, target, version }): PlacementChange => {
      if (action !== 'flow.publish') return { placement, day, kind: action === 'flow.traffic' ? 'split' : 'audiences' };
      return { placement, day, kind: 'published', variantId: target.slice(placement.length + 1), ...(version === null ? {} : { version }) };
    });
  }

  async listVersions(placement: string): Promise<FlowVersion[]> {
    const { results } = await this.db
      .prepare('SELECT variant_id AS variantId, version, substr(created_at, 1, 10) AS day FROM flow_versions WHERE workspace_id = ? AND placement = ? ORDER BY version')
      .bind(this.workspaceId, placement)
      .all<FlowVersion>();
    return results.map(({ variantId, version, day }) => ({ variantId, version, day }));
  }

  async getVersion(placement: string, variantId: string, version: number): Promise<Flow | undefined> {
    const row = await this.db
      .prepare('SELECT flow_json AS json FROM flow_versions WHERE workspace_id = ? AND placement = ? AND variant_id = ? AND version = ?')
      .bind(this.workspaceId, placement, variantId, version)
      .first<{ json: string }>();
    return row ? (JSON.parse(row.json) as Flow) : undefined;
  }

  async listTests(): Promise<FlowTest[]> {
    const { results } = await this.db
      .prepare('SELECT body FROM flow_tests WHERE workspace_id = ?')
      .bind(this.workspaceId)
      .all<{ body: string }>();
    return results.map((r) => JSON.parse(r.body) as FlowTest);
  }

  async saveTest(test: FlowTest): Promise<void> {
    await this.db
      .prepare('INSERT INTO flow_tests (workspace_id, id, body) VALUES (?, ?, ?) ON CONFLICT (workspace_id, id) DO UPDATE SET body = excluded.body')
      .bind(this.workspaceId, test.id, JSON.stringify(test))
      .run();
  }

  async listCampaignNames(): Promise<CampaignName[]> {
    const { results } = await this.db
      .prepare('SELECT placement, name FROM campaigns WHERE workspace_id = ?')
      .bind(this.workspaceId)
      .all<CampaignName>();
    return results.map(({ placement, name }) => ({ placement, name }));
  }

  async saveCampaignName({ placement, name }: CampaignName): Promise<void> {
    await this.db
      .prepare('INSERT INTO campaigns (workspace_id, placement, name) VALUES (?, ?, ?) ON CONFLICT (workspace_id, placement) DO UPDATE SET name = excluded.name')
      .bind(this.workspaceId, placement, name)
      .run();
  }

  async deleteCampaignName(placement: string): Promise<void> {
    await this.db.prepare('DELETE FROM campaigns WHERE workspace_id = ? AND placement = ?').bind(this.workspaceId, placement).run();
  }

  async listLinks(): Promise<FlowLink[]> {
    const { results } = await this.db
      .prepare('SELECT placement, variant_id, home_placement, home_variant_id FROM flow_links WHERE workspace_id = ? ORDER BY rowid')
      .bind(this.workspaceId)
      .all<{ placement: string; variant_id: string; home_placement: string; home_variant_id: string }>();
    return results.map((r) => ({
      placement: r.placement,
      variantId: r.variant_id,
      home: { placement: r.home_placement, variantId: r.home_variant_id },
    }));
  }

  async saveLink({ placement, variantId, home }: FlowLink): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO flow_links (workspace_id, placement, variant_id, home_placement, home_variant_id) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (workspace_id, placement, variant_id) DO UPDATE SET
           home_placement = excluded.home_placement, home_variant_id = excluded.home_variant_id`,
      )
      .bind(this.workspaceId, placement, variantId, home.placement, home.variantId)
      .run();
  }

  async recordSdkHeartbeat(heartbeat: SdkHeartbeat, at: string): Promise<SdkInstall> {
    const row = await this.db
      .prepare(`SELECT ${INSTALL_COLUMNS} FROM sdk_installs WHERE workspace_id = ? AND install_key = ?`)
      .bind(this.workspaceId, installKeyOf(heartbeat))
      .first<InstallRow>();
    const next = applyHeartbeat(row ? toInstall(row) : undefined, heartbeat, at);
    const cutoff = new Date(Date.parse(at) - INSTALL_RETENTION_MS).toISOString();
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO sdk_installs (workspace_id, ${INSTALL_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (workspace_id, install_key) DO UPDATE SET
             os_version = excluded.os_version, key_prefix = excluded.key_prefix,
             last_seen_at = excluded.last_seen_at, last_fetch_at = excluded.last_fetch_at,
             last_event_at = excluded.last_event_at, last_status = excluded.last_status,
             flow_version = excluded.flow_version, variant_id = excluded.variant_id`,
        )
        .bind(
          this.workspaceId,
          next.installKey,
          next.placement,
          next.sdk,
          next.platform,
          next.osVersion,
          next.appVersion,
          next.keyPrefix,
          next.firstSeenAt,
          next.lastSeenAt,
          next.lastFetchAt,
          next.lastEventAt,
          next.lastStatus,
          next.flowVersion,
          next.variantId,
        ),
      this.db
        .prepare('DELETE FROM sdk_installs WHERE workspace_id = ? AND last_seen_at < ?')
        .bind(this.workspaceId, cutoff),
    ]);
    return next;
  }

  async listSdkInstalls(): Promise<SdkInstall[]> {
    const { results } = await this.db
      .prepare(`SELECT ${INSTALL_COLUMNS} FROM sdk_installs WHERE workspace_id = ? ORDER BY last_seen_at DESC LIMIT 200`)
      .bind(this.workspaceId)
      .all<InstallRow>();
    return results.map(toInstall);
  }

  private async seedDemoIfEmpty(): Promise<void> {
    const any = await this.db
      .prepare('SELECT 1 AS found FROM placement_variants WHERE workspace_id = ? LIMIT 1')
      .bind(this.workspaceId)
      .first();
    if (any) return;
    const demo: Flow = { ...DEMO_FLOW, updatedAt: new Date().toISOString() };
    await this.db.batch(this.writeVersion(demo, 100, 'seed'));
  }

  /** Upserts the live variant and appends the immutable version + audit entry, atomically. */
  private writeVersion(flow: Flow, weight: number, action: 'publish' | 'seed', by?: string): SqlStatement[] {
    const json = JSON.stringify(flow);
    const actor = by ?? this.options.actor ?? 'system';
    const updatedAt = flow.updatedAt ?? new Date().toISOString();
    return [
      this.db
        .prepare(
          'INSERT INTO flow_versions (workspace_id, placement, variant_id, version, flow_json, created_by) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .bind(this.workspaceId, flow.placement, flow.variantId, flow.version, json, actor),
      this.db
        .prepare(
          `INSERT INTO placement_variants (workspace_id, placement, variant_id, weight, version, flow_json, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (workspace_id, placement, variant_id) DO UPDATE SET
             weight = excluded.weight, version = excluded.version,
             flow_json = excluded.flow_json, updated_at = excluded.updated_at`,
        )
        .bind(this.workspaceId, flow.placement, flow.variantId, weight, flow.version, json, updatedAt),
      this.db
        .prepare('INSERT INTO audit_log (workspace_id, actor, action, target, metadata_json) VALUES (?, ?, ?, ?, ?)')
        .bind(
          this.workspaceId,
          actor,
          action === 'seed' ? 'flow.seed' : 'flow.publish',
          `${flow.placement}/${flow.variantId}`,
          JSON.stringify({ version: flow.version }),
        ),
    ];
  }
}

function toConfigs(rows: VariantRow[]): PlacementConfig[] {
  const byPlacement = new Map<string, PlacementConfig>();
  for (const row of rows) {
    let config = byPlacement.get(row.placement);
    if (!config) {
      const campaigns = row.campaigns_json ? (JSON.parse(row.campaigns_json) as CampaignRule[]) : [];
      config = withCampaigns({ placement: row.placement, variants: [] }, campaigns);
      byPlacement.set(row.placement, config);
    }
    const platformWeights = {
      ...(row.ios_weight === null ? {} : { ios: Number(row.ios_weight) }),
      ...(row.android_weight === null ? {} : { android: Number(row.android_weight) }),
    };
    config.variants.push({
      id: row.variant_id,
      weight: Number(row.weight),
      ...(Object.keys(platformWeights).length > 0 ? { platformWeights } : {}),
      flow: JSON.parse(row.flow_json) as Flow,
    });
  }
  return [...byPlacement.values()];
}

function toInstall(row: InstallRow): SdkInstall {
  return {
    installKey: row.install_key,
    placement: row.placement,
    sdk: row.sdk,
    platform: row.platform,
    osVersion: row.os_version,
    appVersion: row.app_version,
    keyPrefix: row.key_prefix,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
    lastFetchAt: row.last_fetch_at,
    lastEventAt: row.last_event_at,
    lastStatus: row.last_status === null ? null : Number(row.last_status),
    flowVersion: row.flow_version === null ? null : Number(row.flow_version),
    variantId: row.variant_id,
  };
}

function isUniqueViolation(err: unknown): boolean {
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(String((err as Error)?.message ?? err));
}
