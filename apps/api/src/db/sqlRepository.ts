import { DEMO_FLOW, type AnalyticsEvent, type Flow, type PlacementConfig } from '@kopees/core';
import type { FlowRepository, FunnelStepMetric, VariantFunnel } from '../store.js';
import type { SqlDatabase, SqlStatement } from './sql.js';

/** Raw analytics events older than this are pruned when new events arrive. */
const DEFAULT_EVENT_RETENTION_DAYS = 90;
/** Two publishes of the same variant at once both try to claim the next version: retry the loser. */
const PUBLISH_ATTEMPTS = 3;

interface VariantRow {
  placement: string;
  variant_id: string;
  weight: number;
  flow_json: string;
}

interface FunnelRow {
  variant_id: string;
  event: string;
  screen_id: string | null;
  users: number;
}

export interface SqlFlowRepositoryOptions {
  /** Seed the demo flow when the workspace has no placements yet (self-hosting and dev). */
  seedDemo?: boolean;
  eventRetentionDays?: number;
  /** Recorded in flow_versions.created_by and the audit log. */
  actor?: string;
}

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
        'SELECT placement, variant_id, weight, flow_json FROM placement_variants WHERE workspace_id = ? AND placement = ? ORDER BY rowid',
      )
      .bind(this.workspaceId, placement)
      .all<VariantRow>();
    return toConfigs(results)[0];
  }

  async listPlacements(): Promise<PlacementConfig[]> {
    // One query for every placement and variant, grouped in memory (no N+1).
    const { results } = await this.db
      .prepare(
        'SELECT placement, variant_id, weight, flow_json FROM placement_variants WHERE workspace_id = ? ORDER BY placement, rowid',
      )
      .bind(this.workspaceId)
      .all<VariantRow>();
    return toConfigs(results);
  }

  async saveFlow(
    placement: string,
    flow: Flow,
    variantId = flow.variantId,
    weight = 100,
  ): Promise<PlacementConfig> {
    for (let attempt = 1; ; attempt += 1) {
      const prev = await this.db
        .prepare(
          'SELECT version FROM placement_variants WHERE workspace_id = ? AND placement = ? AND variant_id = ?',
        )
        .bind(this.workspaceId, placement, variantId)
        .first<{ version: number }>();
      const updated: Flow = {
        ...flow,
        placement,
        variantId,
        version: (prev?.version ?? 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      try {
        await this.db.batch(this.writeVersion(updated, weight, 'publish'));
        break;
      } catch (err) {
        // flow_versions' primary key rejects a second write of the same version.
        if (attempt >= PUBLISH_ATTEMPTS || !isUniqueViolation(err)) throw err;
      }
    }
    return (await this.getPlacement(placement))!;
  }

  async recordEvents(batch: AnalyticsEvent[]): Promise<void> {
    if (batch.length === 0) return;
    const insert = this.db.prepare(
      'INSERT INTO events (workspace_id, placement, variant_id, event, screen_id, user_id, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const retentionMs = (this.options.eventRetentionDays ?? DEFAULT_EVENT_RETENTION_DAYS) * 86_400_000;
    await this.db.batch([
      ...batch.map((e) =>
        insert.bind(this.workspaceId, e.placement, e.variantId, e.event, e.screenId ?? null, e.userId, e.timestamp),
      ),
      this.db.prepare('DELETE FROM events WHERE occurred_at < ?').bind(Date.now() - retentionMs),
    ]);
  }

  async getFunnel(placement: string): Promise<VariantFunnel[]> {
    const config = await this.getPlacement(placement);
    if (!config) return [];

    // Unique users per (variant, event, screen) in one grouped query over idx_events_funnel.
    const { results } = await this.db
      .prepare(
        `SELECT variant_id, event, screen_id, COUNT(DISTINCT user_id) AS users
           FROM events
          WHERE workspace_id = ? AND placement = ?
            AND event IN ('flow_started', 'flow_completed', 'screen_viewed')
          GROUP BY variant_id, event, screen_id`,
      )
      .bind(this.workspaceId, placement)
      .all<FunnelRow>();

    const count = (variantId: string, event: string, screenId: string | null = null) =>
      results
        .filter((r) => r.variant_id === variantId && r.event === event && (screenId === null || r.screen_id === screenId))
        .reduce((sum, r) => sum + Number(r.users), 0);

    return config.variants.map((variant) => {
      const starts = count(variant.id, 'flow_started');
      const completions = count(variant.id, 'flow_completed');
      const steps: FunnelStepMetric[] = variant.flow.screens.map((screen) => {
        const views = count(variant.id, 'screen_viewed', screen.id);
        return {
          screenId: screen.id,
          views,
          conversionFromStart: starts > 0 ? Math.round((views / starts) * 100) : 0,
        };
      });
      return {
        variantId: variant.id,
        starts,
        completions,
        completionRate: starts > 0 ? Math.round((completions / starts) * 100) : 0,
        steps,
      };
    });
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
  private writeVersion(flow: Flow, weight: number, action: 'publish' | 'seed'): SqlStatement[] {
    const json = JSON.stringify(flow);
    const actor = this.options.actor ?? 'system';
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
      config = { placement: row.placement, variants: [] };
      byPlacement.set(row.placement, config);
    }
    config.variants.push({ id: row.variant_id, weight: Number(row.weight), flow: JSON.parse(row.flow_json) as Flow });
  }
  return [...byPlacement.values()];
}

function isUniqueViolation(err: unknown): boolean {
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(String((err as Error)?.message ?? err));
}
