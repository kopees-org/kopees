/**
 * `npm run stripe:setup`: creates what Kopees sells in the Stripe account of STRIPE_SECRET_KEY:
 * a product for each paid plan, its monthly and yearly price, and the page where customers
 * change or cancel. Prices come from billing/plans.ts. Safe to run again: it changes only what
 * differs, and people who already subscribed keep their price.
 *
 * It runs in test mode only, unless you add --live.
 */
import { INTERVALS, PAID_PLANS, PLAN_METADATA, PORTAL_METADATA, lookupKey, planById, type Interval, type PaidPlanId } from './billing/index.js';
import { StripeClient, StripeError, type StripeList } from './billing/stripe.js';

interface Price {
  id: string;
  product: string;
  unit_amount: number;
  currency: string;
}

/** "Software as a service, business use", which Stripe Tax and Managed Payments both know. */
const TAX_CODE = 'txcd_10103001';

export async function setUpStripe(stripe: StripeClient, log: (line: string) => void): Promise<void> {
  const offered: Array<{ product: string; prices: string[] }> = [];
  for (const id of PAID_PLANS) {
    const product = `kopees_${id}`;
    const details = { name: `Kopees ${planById(id).name}`, tax_code: TAX_CODE, metadata: { [PLAN_METADATA]: id } };
    const exists = await stripe.get(`products/${product}`).then(
      () => true,
      (err: unknown) => {
        if (err instanceof StripeError && err.status === 404) return false;
        throw err;
      },
    );
    await stripe.post(exists ? `products/${product}` : 'products', exists ? details : { id: product, ...details });
    const prices: string[] = [];
    for (const interval of INTERVALS) prices.push(await setPrice(stripe, id, interval, product, log));
    offered.push({ product, prices });
  }

  const portal = {
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: ['email', 'name', 'address', 'tax_id'] },
      subscription_cancel: { enabled: true, mode: 'at_period_end' },
      // A new plan starts at once, and what's left of the old one is taken off its price.
      subscription_update: { enabled: true, default_allowed_updates: ['price'], proration_behavior: 'always_invoice', products: offered },
    },
    metadata: { [PORTAL_METADATA]: '1' },
  };
  const all = await stripe.get<StripeList<{ id: string; metadata: Record<string, string> }>>('billing_portal/configurations', { active: true, limit: 100 });
  const mine = all.data.find((c) => c.metadata[PORTAL_METADATA]);
  await stripe.post(mine ? `billing_portal/configurations/${mine.id}` : 'billing_portal/configurations', portal);
  log(`Billing page: ${mine ? 'updated' : 'created'}`);
}

async function setPrice(stripe: StripeClient, plan: PaidPlanId, interval: Interval, product: string, log: (line: string) => void): Promise<string> {
  const { name, price } = planById(plan);
  const cents = price[interval] * 100;
  const key = lookupKey(plan, interval);
  const what = `${name}, $${price[interval]} a ${interval}`;
  const now = (await stripe.get<StripeList<Price>>('prices', { lookup_keys: [key], active: true })).data[0];
  if (now && now.unit_amount === cents && now.currency === 'usd' && now.product === product) {
    log(`${what}: already there`);
    return now.id;
  }
  // Stripe's prices can't be edited. The new one takes over the lookup key.
  const created = await stripe.post<Price>('prices', {
    product,
    currency: 'usd',
    unit_amount: cents,
    recurring: { interval },
    tax_behavior: 'exclusive',
    lookup_key: key,
    transfer_lookup_key: true,
    metadata: { [PLAN_METADATA]: plan },
  });
  log(`${what}: created`);
  return created.id;
}

if (process.argv[1]?.endsWith('stripeSetup.ts')) {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    console.error('Put STRIPE_SECRET_KEY in .env.local first. See docs/PAYMENTS.md.');
    process.exit(1);
  }
  const stripe = new StripeClient(key);
  if (!stripe.testMode && !process.argv.includes('--live')) {
    console.error('This is a live key. Use a test key (sk_test_…), or add --live if you really mean it.');
    process.exit(1);
  }
  console.log(`Stripe ${stripe.testMode ? 'test' : 'LIVE'} mode`);
  await setUpStripe(stripe, (line) => console.log(`  ${line}`));
}
