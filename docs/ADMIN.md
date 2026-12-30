# The server's admin

A page in Studio for the person who runs the server: sign-ups, workspaces, plans, AI use and health of **all** workspaces, and a few controls. It is off unless you turn it on.

## Turn it on

1. Set `ADMIN_EMAIL` to one email address: in `.env.local` for the Node server (it also needs `DATABASE_PATH` and a way to sign in), or under `[vars]` in your Wrangler config on Cloudflare.
2. Apply the database migrations (`0021_admin.sql`, `0022_refunded_payments.sql`) and restart or deploy the API.
3. Sign in to Studio with that address. The account menu at the bottom left has **Server admin**, or open `/?page=admin`.

GitHub and Google give Kopees the main address of that account. If it's another one, sign in with an email code.

## Who can open it

Only a signed-in person whose verified address is `ADMIN_EMAIL`. The API checks that on every request, against the database. Everyone else, and every API key including `STUDIO_API_KEY`, gets the same "Not found" as for an address that doesn't exist. Without `ADMIN_EMAIL` the routes aren't there. Whoever controls that inbox controls the admin, so protect it well.

## What it shows

| Page | What |
|---|---|
| Overview | What needs a look, sign-ups, new and active workspaces, apps connected, people who saw a flow this month, monthly revenue |
| Workspaces | Search, filter and sort them all. A workspace's page has its members, plan, keys, AI use and recent changes |
| People | Everyone with a Studio account |
| Revenue | Pro and Team, monthly and yearly, cancellations and failed payments, at list prices. Below it, each payment of the last 12 months from Stripe, without tax and before Stripe's fee |
| AI agent | Replies and tokens per day, and who uses the agent most |
| Health | The database, events that couldn't be counted, sign-in codes, invites, workspaces waiting to be erased |
| Admin log | The last changes made here |

It doesn't show flows, AI chats, or the answers and events of single people who use an app. A workspace with a data region keeps its events there: the server only asks it for the number of people a month.

## What it can do

Every change asks first and is written to the audit log.

| Control | What happens |
|---|---|
| Give a free plan | The workspace has the limits of Pro or Team until the end of a day (UTC), without paying. A bigger plan it pays for still counts |
| Check with Stripe | Reads the subscription again, for a payment that didn't arrive. Changes nothing at Stripe |
| Mark as refunded | Takes one payment out of the revenue, with a note only you see. Its plan doesn't count as monthly revenue either, until the next payment. **No money moves and the plan keeps running**: [refund in Stripe](PAYMENTS.md#refunds). You can undo it |
| Restore | Brings back a deleted workspace before it's erased, with its members and keys |
| Revoke a key | The key stops working within two minutes. It can't be undone |
| Sign out | Ends all Studio sessions of a person, within a minute. API keys keep working |
| Pause the AI agent | Nobody can send it a message until you turn it back on. Live apps aren't affected |

## Payments from Stripe

The list is read from Stripe each time the Revenue page opens, up to 500 payments. With a [restricted key](https://docs.stripe.com/keys/restricted-api-keys) in `STRIPE_SECRET_KEY`, allow it to read invoices. A refund made in Stripe doesn't mark the payment by itself. Payments of workspaces that were erased aren't listed.

## Cost on Cloudflare

It adds no service. Pages read the account database while they're open. The number of people is asked from at most 200 workspaces, and kept for 10 minutes.
