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

`STRIPE_SECRET_KEY` is the switch: once the server has it, plans are on sale and the free plan's limits count. So it comes last. On Cloudflare, `wrangler secret put` works at once, without a deploy. It asks for the value, so the value isn't in your shell history.

1. In Stripe, finish your business details. Check the name on card statements and the support email, which customers see.
2. Decide how you handle tax, and set `STRIPE_TAX`. For `managed`, first turn on [Managed Payments](https://dashboard.stripe.com/settings/managed-payments). Stripe decides who can use it. Its settings also say whether Stripe refunds customers without asking you, which it does unless you change it.
3. In Stripe's billing settings, turn on emails about failed payments, and choose to cancel a subscription after the last retry. The terms promise both that the plan stays while Stripe retries and that it ends after that.
4. Deploy the API with all database migrations applied.
5. Create the products, prices and billing page with your live key. Products you already made in Stripe are used if they're named `Kopees Pro` and `Kopees Team`, and so are their prices if they fit. This asks for the key and forgets it afterwards:

   ```bash
   (printf 'Live key: '; read -rs STRIPE_SECRET_KEY; echo; export STRIPE_SECRET_KEY; npm run stripe:setup -- --live)
   ```

6. In Stripe, add a [webhook](https://dashboard.stripe.com/webhooks) to `https://<your API>/v1/billing/webhook` with these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Save its signing secret as `STRIPE_WEBHOOK_SECRET`, and who sells the plans as `BILLING_SELLER`.
7. Put your terms, refund rule and prices online. For kopees.com, `PRICING=1` before the deploy command adds the pricing page and what the terms and privacy policy say about paying.
8. Set `STRIPE_SECRET_KEY`. Plans are now on sale. Buy one yourself, check that Stripe shows the webhook's events as delivered, and refund it.

To stop selling, delete `STRIPE_SECRET_KEY`. That also turns off all limits, but doesn't cancel anyone's subscription: do that in Stripe.

## Refunds

Refund the payment in Stripe, and cancel the subscription there too: a refund alone leaves the plan running. If you cancel at once, the workspace moves to Free and nothing is deleted. Stripe keeps its fee for the payment. Then mark the payment as refunded in the [server's admin](ADMIN.md), so it doesn't count as revenue there.

With Managed Payments, customers can also ask Stripe for a refund. Stripe can agree without asking you, for up to 60 days, and also when you don't answer its question about a customer within 48 hours. See [how it works](https://docs.stripe.com/payments/managed-payments/how-it-works).

## Promo codes

Stripe's payment page has a box for promo codes. Make them in Stripe under [Coupons](https://dashboard.stripe.com/coupons): a coupon says how much is taken off and for how long, and its codes are what people type. Limit each code to one use if it's for one person. Anyone who has a code can use it, so don't put free ones in the repo. With a 100% code, Stripe still asks for a card, but charges nothing.

## Changing prices or limits

Everything is in `apps/api/src/billing/plans.ts`. A test tells you where `apps/site/pricing.html` has to change with it. After changing a price, run `npm run stripe:setup` again. People who already subscribed keep their old price.
