/**
 * `npm run stripe:setup`: creates what Kopees sells in the Stripe account of STRIPE_SECRET_KEY:
 * a product for each paid plan, its monthly and yearly price, and the page where customers
 * change or cancel. Prices come from billing/plans.ts. Safe to run again: it changes only what
 * differs, and people who already subscribed keep their price. Products and prices that someone
 * made by hand in Stripe are used if they fit: the product by its name, such as "Kopees Pro".
 *
 * It runs in test mode only, unless you add --live.
 */
import { INTERVALS, PAID_PLANS, PLAN_METADATA, PORTAL_METADATA, lookupKey, planById, type Interval, type PaidPlanId } from './billing/index.js';
import { StripeClient, type StripeList } from './billing/stripe.js';

interface Price {
  id: string;
  product: string;
  unit_amount: number;
  currency: string;
  billing_scheme: string;
  tax_behavior: string | null;
  recurring: { interval: string; interval_count: number; usage_type: string } | null;
}

interface Product {
  id: string;
  name: string;
  active: boolean;
  metadata: Record<string, string>;
}

/** "Software as a service, business use", which Stripe Tax and Managed Payments both know. */
const TAX_CODE = 'txcd_10103001';

export async function setUpStripe(stripe: StripeClient, log: (line: string) => void): Promise<void> {
  const offered: Array<{ product: string; prices: string[] }> = [];
  const products = (await stripe.get<StripeList<Product>>('products', { limit: 100 })).data;
  for (const id of PAID_PLANS) {
    const name = `Kopees ${planById(id).name}`;
    const details = { name, active: true, tax_code: TAX_CODE, metadata: { [PLAN_METADATA]: id } };
    const known = productOf(products, id, name);
    const { id: product } = await stripe.post<Product>(known ? `products/${known.id}` : 'products', known ? details : { id: `kopees_${id}`, ...details });
    log(`${name}: ${known ? 'already there' : 'created'}`);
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

/** The product of a plan: the one this script knows, else one with its name. One in use comes before an archived one. */
function productOf(products: Product[], plan: PaidPlanId, name: string): Product | undefined {
  const rank = (p: Product): number => {
    const ours = p.id === `kopees_${plan}` || p.metadata[PLAN_METADATA] === plan;
    if (!ours && p.name.trim().toLowerCase() !== name.toLowerCase()) return 0;
    return (p.active ? 2 : 0) + (ours ? 2 : 1);
  };
  return products.filter((p) => rank(p) > 0).sort((a, b) => rank(b) - rank(a))[0];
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
  const names = { lookup_key: key, transfer_lookup_key: true, metadata: { [PLAN_METADATA]: plan } };
  const others = (await stripe.get<StripeList<Price>>('prices', { product, active: true, limit: 100 })).data;
  const same = others.find(
    (p) =>
      p.unit_amount === cents &&
      p.currency === 'usd' &&
      p.billing_scheme === 'per_unit' &&
      p.recurring?.interval === interval &&
      p.recurring.interval_count === 1 &&
      p.recurring.usage_type === 'licensed' &&
      p.tax_behavior !== 'inclusive',
  );
  if (same) {
    await stripe.post(`prices/${same.id}`, { ...names, ...(same.tax_behavior === 'exclusive' ? {} : { tax_behavior: 'exclusive' }) });
    log(`${what}: found, and set up for Kopees`);
    return same.id;
  }
  // A price's amount can't be edited. The new one takes over the lookup key.
  const created = await stripe.post<Price>('prices', {
    product,
    currency: 'usd',
    unit_amount: cents,
    recurring: { interval },
    tax_behavior: 'exclusive',
    ...names,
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
