/** A small stand-in for Stripe's API, for tests. It keeps customers, payment pages and subscriptions. */
import { PLAN_METADATA } from './plans.js';
import type { StripeInvoice, StripeSubscription } from './stripe.js';

type FakeSubscription = StripeSubscription & { customer: string };

const PERIOD_END = Date.parse('2027-01-27T00:00:00Z') / 1000;

export class FakeStripe {
  readonly calls: Array<{ method: string; path: string; params: URLSearchParams; idempotencyKey: string | null }> = [];
  readonly sessions: Array<{ id: string; customer: string; price: string; status: 'open' | 'expired' }> = [];
  subscriptions: FakeSubscription[] = [];
  invoices: StripeInvoice[] = [];
  down = false;
  private customers = new Map<string, string>();

  /** What a `customer.subscription.updated` event for this customer looks like. */
  event(customer: string, type = 'customer.subscription.updated'): string {
    return JSON.stringify({ id: 'evt_1', type, data: { object: { customer } } });
  }

  subscribe(customer: string, plan: string, status = 'active', over: Partial<StripeSubscription> = {}): FakeSubscription {
    const sub: FakeSubscription = {
      id: `sub_${this.subscriptions.length + 1}`,
      customer,
      status,
      created: this.subscriptions.length + 1,
      cancel_at: null,
      cancel_at_period_end: false,
      items: { data: [{ current_period_end: PERIOD_END, price: { id: 'price', metadata: { [PLAN_METADATA]: plan }, recurring: { interval: 'month' } } }] },
      ...over,
    };
    this.subscriptions.push(sub);
    return sub;
  }

  /** Someone paid. The newest comes first, as at Stripe. */
  pay(customer: string, over: Partial<StripeInvoice> = {}): StripeInvoice {
    const invoice: StripeInvoice = {
      id: `in_${this.invoices.length + 1}`,
      customer,
      created: Math.floor(Date.now() / 1000),
      currency: 'usd',
      amount_paid: 2280,
      total_excluding_tax: 1900,
      billing_reason: 'subscription_create',
      status_transitions: { paid_at: null },
      parent: { subscription_details: { subscription: 'sub_1' } },
      lines: { data: [{ period: { end: PERIOD_END } }] },
      ...over,
    };
    this.invoices.unshift(invoice);
    return invoice;
  }

  readonly fetch = async (input: string, init: RequestInit): Promise<Response> => {
    const url = new URL(input);
    const path = url.pathname.replace('/v1/', '');
    const method = init.method ?? 'GET';
    const params = method === 'GET' ? url.searchParams : new URLSearchParams(String(init.body));
    const idempotencyKey = new Headers(init.headers).get('Idempotency-Key');
    this.calls.push({ method, path, params, idempotencyKey });
    if (this.down) return Response.json({ error: { type: 'api_error' } }, { status: 500 });
    const list = (data: unknown[]) => Response.json({ data, has_more: false });

    if (path === 'customers') {
      const id = this.customers.get(idempotencyKey!) ?? `cus_${this.customers.size + 1}`;
      this.customers.set(idempotencyKey!, id);
      return Response.json({ id });
    }
    if (path === 'prices') return list([{ id: `price_for_${params.get('lookup_keys[0]')}`, metadata: {}, recurring: null }]);
    if (path === 'subscriptions') return list(this.subscriptions.filter((s) => s.customer === params.get('customer')));
    if (path === 'invoices') {
      const from = this.invoices.findIndex((i) => i.id === params.get('starting_after')) + 1;
      const page = this.invoices.slice(from, from + Number(params.get('limit')));
      return Response.json({ data: page, has_more: from + page.length < this.invoices.length });
    }
    const invoice = /^invoices\/(\w+)$/.exec(path) && this.invoices.find((i) => path === `invoices/${i.id}`);
    if (invoice) return Response.json(invoice);
    if (path === 'billing_portal/configurations') return list([{ id: 'bpc_other', metadata: {} }, { id: 'bpc_kopees', metadata: { kopees_portal: '1' } }]);
    if (path === 'billing_portal/sessions') return Response.json({ url: `https://billing.stripe.test/${params.get('configuration')}` });
    if (path === 'checkout/sessions' && method === 'GET') return list(this.sessions.filter((s) => s.customer === params.get('customer') && s.status === 'open'));
    if (path === 'checkout/sessions') {
      const session = { id: `cs_${this.sessions.length + 1}`, customer: params.get('customer')!, price: params.get('line_items[0][price]')!, status: 'open' as const };
      this.sessions.push(session);
      return Response.json({ url: `https://checkout.stripe.test/${session.id}` });
    }
    const expired = /^checkout\/sessions\/(\w+)\/expire$/.exec(path)?.[1];
    if (expired) {
      this.sessions.find((s) => s.id === expired)!.status = 'expired';
      return Response.json({});
    }
    return Response.json({ error: { code: 'unexpected_call' } }, { status: 404 });
  };
}
