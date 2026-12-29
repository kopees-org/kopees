# Paid plans with Stripe

For a server that sells plans, like kopees.com. If you run Kopees for yourself or your team, skip this page: without a Stripe key there are no plans and no limits.

It needs [sign-in](SELF_HOSTING.md) and, on Cloudflare, the D1 database.

## Try it in test mode

In test mode no real money moves, and only [Stripe's test cards](https://docs.stripe.com/testing) work.

1. In Stripe, open the [test API keys](https://dashboard.stripe.com/test/apikeys) and copy the secret key. Put it in `.env.local`:

   ```bash
   STRIPE_SECRET_KEY=sk_test_…
   ```

2. Create the products, prices and billing page in Stripe:

   ```bash
   npm run stripe:setup
   ```

3. Start Kopees with `npm run dev`, sign in, and open **Settings → Billing**.

Studio asks Stripe for the plan when you come back from paying, so this works without a webhook. To also get Stripe's events on your computer, use the [Stripe CLI](https://docs.stripe.com/stripe-cli) and put the secret it prints in `STRIPE_WEBHOOK_SECRET`:

```bash
stripe listen --forward-to localhost:8787/v1/billing/webhook
```

## Settings

| Name | What it does |
|---|---|
| `STRIPE_SECRET_KEY` | Turns plans on. Secret. |
| `STRIPE_WEBHOOK_SECRET` | Checks that events come from Stripe. Secret. Without it, renewals and failed payments are noticed only when an owner comes back from Stripe's pages. |
| `STRIPE_TAX` | `automatic`: [Stripe Tax](https://docs.stripe.com/tax) adds tax where you're registered. `managed`: [Managed Payments](https://docs.stripe.com/payments/managed-payments), where Stripe is the seller and handles tax. With it, people see and pay the price in their own currency, at Stripe's rate. Empty: no tax is added. |
| `BILLING_SELLER` | Who people pay, as Studio shows it. |

The name and address on invoices come from your Stripe account.

## Going live

1. Finish your business details in Stripe, and decide how you handle tax.
2. Apply the database migrations.
3. Set `STRIPE_SECRET_KEY` with your live key. On Cloudflare: `npx wrangler secret put STRIPE_SECRET_KEY`.
4. Run the setup once with the live key: `npm run stripe:setup -- --live`.
5. In Stripe, add a [webhook](https://dashboard.stripe.com/webhooks) to `https://<your API>/v1/billing/webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Save its signing secret as `STRIPE_WEBHOOK_SECRET`.
6. In Stripe's billing settings, turn on emails about failed payments, and choose to cancel a subscription after the last retry. The terms promise both that the plan stays while Stripe retries and that it ends after that.
7. Build the site with `PRICING=1`. It adds the pricing page and what the terms and privacy policy say about paying.

## Changing prices or limits

Everything is in `apps/api/src/billing/plans.ts`. A test tells you where `apps/site/pricing.html` has to change with it. After changing a price, run `npm run stripe:setup` again. People who already subscribed keep their old price.
