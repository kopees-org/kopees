# ADR 0001: Where analytics events live

- **Status:** accepted by the maintainer on 2026-12-23: option A
- **Date:** 2026-12-23. Prices are from the vendors' own pages on that day, in US dollars, before tax.

## The problem

On Cloudflare, each workspace's Durable Object keeps its latest 50,000 raw events, all loaded into memory when it starts. The daily counts that Studio shows are kept for good, but three things are limited by the raw events:

- **Unique people.** Someone counts once per step only while their earlier event is still stored. In a busy app, a returning person can be counted again.
- **New questions**, such as quiz answers or time to complete, can only look at the latest 50,000 events.
- **Lost events.** There is no queue or archive, so an event that fails to save is gone.

## What we need

1. Funnels by flow, step, platform and day, and campaign comparisons, for 90 days in under 500 ms.
2. Exact counts of unique people, because teams pick winners by them.
3. Deleting one workspace's events, and later keeping them in one region (step R.5).
4. Self-hosting that still needs no setup: SQLite, behind the same `AnalyticsStore` interface.
5. A low cost while there are few customers.

## Options

Example load: one workspace with **1 million events a day** (30 million a month), about 10 events per request, 300 bytes each. Costs are estimates from list prices.

| | A. Durable Object counts + R2 archive | B. Workers Analytics Engine | C. ClickHouse Cloud | D. Postgres (Neon) through Hyperdrive |
|---|---|---|---|---|
| **Store, a month** | About $12: 61.5M rows written, 50M included | $5: 20M points above the included 10M. Not billed yet | About $159 (Basic, one 8 GB unit, always on). About $436 for two Scale units | About $84 (1 CU always on, 90 days of events) |
| **Cost with no traffic** | About $0 | $0 | Low if it can sleep; steady events keep it awake | Low if it can sleep; steady events keep it awake |
| **Unique people** | Exact | Estimates: busy workspaces are sampled | Exact | Exact |
| **Keeps data for** | Counts: always. Raw events: as long as we choose | 3 months, fixed | As long as we choose | As long as we choose |
| **Delete one workspace** | Yes: its object and its R2 folder | No delete found in the docs | Yes | Yes |
| **Regions** | EU and US guaranteed. Asia-Pacific is only a hint | No region choice found in the docs | AWS regions in the EU, US and Asia; one service each, so the cost repeats | One region per project, so the cost repeats |
| **New kinds of questions** | Over the archive, in seconds rather than milliseconds | Yes, on sampled data | Best | Good, slower as tables grow |
| **Something new to run** | A queue and a bucket | Nothing | A second vendor | A second vendor |
| **Main limit** | 10 GB per workspace object | Sampling | Cost | Large event tables need partitions and care |

**Every option also needs** the queue and the R2 archive from step A.2: about $3.20 a month for the queue at this load (one message per request), plus well under $1 for each month of archived events.

Option A wasn't on the launch plan's list. It is here because the daily counts are already in the Durable Object, so most of it exists.

## Recommendation: A, with the door open to C

Keep counts in each workspace's Durable Object, send events through Cloudflare Queues, and archive raw events to R2.

- It is exact and cheap, and it costs almost nothing while a workspace is quiet.
- Each workspace is already separate, so deleting one or keeping it in the EU or US is simple.
- It is SQLite in both places, so the cloud and self-hosted versions can share their queries.

**How it would work**

1. `POST /v1/events` checks the batch, puts it on the queue and answers.
2. A consumer writes the raw events to R2, by workspace and day, and passes the batch to the workspace's Durable Object.
3. The object keeps one small row per person and step for 90 days, to count people once, and updates the daily counts. It no longer stores raw events or loads them into memory.
4. A batch that arrives twice changes no counts. Its archived lines repeat, with the same `batchId`.
5. A batch that keeps failing for about two and a half hours goes to a dead-letter queue, and from there to `failed-events/` in R2, because queues delete old messages. An hourly job counts those again. After a week it moves a batch that still fails to `uncounted-events/`, for a person to look at.

The queue and the bucket are optional. Without them the object counts events itself and keeps the latest 50,000 raw ones.

**What we give up**

- Free-form questions over raw events are slow. Cloudflare's Basin SQL (formerly R2 SQL) can query the archive for $2.50 per TB scanned if the files are Parquet, not the NDJSON in step A.2.
- After 90 days, a returning person counts as new.
- At about 52 bytes per person and step (measured below), 1 million events a day fills 4.7 GB of the object's 10 GB in 90 days. A workspace above roughly 2 million a day needs its object split by flow.

**When to move to ClickHouse:** a workspace passes 1 million events a day, or customers need to explore raw events live in Studio. The archive makes that a backfill rather than a loss, and the `AnalyticsStore` interface keeps the rest of the code the same.

## Measured (step A.5, 2026-12-23)

On a Mac with Node's SQLite, through the same code the Durable Object runs: 4.45 million events in 40 seconds, each from a new person at a step (the worst case), over 12 flows and 90 days.

| | Result |
|---|---|
| Stored per person and step | 1 row, 51.8 bytes |
| Counting a batch of 90 events | 0.65 ms (p50), 2.3 ms (p95) |
| 90-day report, 1,620 daily rows | 0.2 ms (p95) |
| Funnel | 0.05 ms (p95) |

**Not measured:** the same load on Cloudflare, where the network adds to every request, and a list at its full 90 million rows. A 90-day report can also have up to about 29,000 daily rows for 12 flows, 18 times the test. The target of 500 ms leaves plenty of room for all three, but check it when a workspace gets near 1 million events a day.

## Sources

- Cloudflare: [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limits](https://developers.cloudflare.com/durable-objects/platform/limits/) and [data location](https://developers.cloudflare.com/durable-objects/reference/data-location/)
- Cloudflare: Analytics Engine [pricing](https://developers.cloudflare.com/analytics/analytics-engine/pricing/), [limits](https://developers.cloudflare.com/analytics/analytics-engine/limits/) and [sampling](https://developers.cloudflare.com/analytics/analytics-engine/sampling/)
- Cloudflare: [Queues pricing](https://developers.cloudflare.com/queues/platform/pricing/), [Basin SQL pricing](https://developers.cloudflare.com/basin-sql/platform/pricing/) (also gives the R2 storage price from January 2027) and [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/)
- [ClickHouse Cloud pricing](https://clickhouse.com/pricing) and [regions](https://clickhouse.com/docs/cloud/reference/supported-regions)
- [Neon pricing](https://neon.com/pricing) and [regions](https://neon.com/docs/introduction/regions)
