# ADR 0003: Paid plans, in this repository and off by default

- **Status:** accepted by the maintainer on 2026-12-27
- **Date:** 2026-12-27

## The problem

The hosted version needs paid plans. GOVERNANCE.md allows billing code to live outside this repository. Payments also bring in someone else's system, which can be slow, down, or send the same message twice.

## Decision

**1. The code is in this repository, and off without a Stripe key.** A server without `STRIPE_SECRET_KEY` has no plans, no payment pages and no limits from a plan. Self-hosting stays free and complete. One code base means there is no hidden version to keep in step, and everyone can read what the hosted service does.

**2. A plan belongs to a workspace.** Only a signed-in owner can change it. An API key can't, because it may be in the hands of an AI agent.

**3. Stripe is the source of truth.** We don't work out the plan from what an event says. An event only tells us to look: we read the customer's subscriptions again and save the one that counts. The same happens when someone comes back from Stripe's pages. So events can arrive twice, late, in the wrong order, or not at all.

**4. Stripe hosts the pages with card details.** Paying, changing plan, cards, invoices and canceling all happen there. Card numbers never reach Kopees.

**5. An app never breaks over a bill.** Published flows are served without looking at the plan. Limits only refuse a change that adds something the plan has no room for. After moving to a smaller plan, everything that was live stays live and can still be changed or published again.

**6. Nobody pays for something they deleted.** A workspace with a running plan can't be deleted, and neither can the account that owns it, until the plan is canceled.

## How it fits together

| Part | Where |
|---|---|
| Prices and limits, in one list | `apps/api/src/billing/plans.ts` |
| Limits on what is live, for Studio, the API and AI agents at once | `apps/api/src/billing/limits.ts` |
| Calls to Stripe, with plain `fetch` | `apps/api/src/billing/stripe.ts` |
| The saved plan of each workspace | table `billing` (migration 0017) |
| Routes | `/v1/billing`, `/v1/billing/checkout`, `/portal`, `/refresh`, `/webhook` |
| Products, prices and billing page in Stripe | `npm run stripe:setup` |

A price in Stripe says which plan it buys in its metadata. When a price changes, people who already subscribed keep the old one.

## How things are counted

- **People:** everyone who opened a flow in a calendar month (UTC), each once. Over the limit for one month, Studio only says so. Over it for a second month in a row, publishing pauses until a bigger plan or the next month.
- **Live flows:** flows that get people, from a campaign's split or one of its audiences. A flow in two campaigns is one flow.
- **Campaigns:** the ones somebody opened in the last 30 days, and the one being changed. A placement made by mistake doesn't use up the plan.
- **Analytics history:** charts reach as far back as the plan says. The numbers themselves are kept, so they're there after choosing a bigger plan.

A refusal because of a plan has `planLimit` in its JSON, the name of the limit. Studio then opens the Upgrade dialog, if a bigger plan has more of it.

## What we give up

- A payment page can't open while Stripe is down. Plans that are already paid keep working.
- Setting up a server that sells plans takes a Stripe account and a few steps ([PAYMENTS.md](../PAYMENTS.md)).
