const site = 'https://adamharzafi.github.io';

export default {
  async fetch(request, env) {
    const headers = {
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': site,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    if (request.headers.get('Origin') !== site) return reply({}, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const ready = Date.parse(env.SANDBOX_EXPIRES_AT) > Date.now() &&
      /^pk_test_/.test(env.STRIPE_PUBLISHABLE_KEY || '') &&
      /^(sk|rk|rkcs)_test_/.test(env.STRIPE_SECRET_KEY || '');
    const path = new URL(request.url).pathname;
    if (path === '/config' && request.method === 'GET') {
      return reply({ publishableKey: ready ? env.STRIPE_PUBLISHABLE_KEY : null });
    }
    if (!['/session', '/intent'].includes(path) || request.method !== 'POST') return reply({}, 404);
    if (!ready) return reply({}, 503);
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) return reply({}, 415);
    const data = await request.json().catch(() => null);
    if (![500, 1000, 2500].includes(data?.amount) ||
        typeof data?.attempt !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.attempt)) return reply({}, 400);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await env.SESSION_LIMIT.limit({ key: ip })).success) return reply({}, 429);

    const inline = path === '/intent';
    const body = new URLSearchParams(inline ? {
      amount: String(data.amount), currency: 'eur', description: 'Donazione di prova a Harzafi FSL',
      'payment_method_types[0]': 'card'
    } : {
      mode: 'payment', ui_mode: 'embedded_page', submit_type: 'donate',
      redirect_on_completion: 'never', locale: 'it',
      'payment_method_types[0]': 'card',
      'line_items[0][price_data][currency]': 'eur',
      'line_items[0][price_data][unit_amount]': String(data.amount),
      'line_items[0][price_data][product_data][name]': 'Donazione di prova a Harzafi FSL',
      'line_items[0][quantity]': '1'
    });
    try {
      const resource = inline ? 'payment_intents' : 'checkout/sessions';
      const response = await fetch('https://api.stripe.com/v1/' + resource, {
        method: 'POST', body,
        headers: {
          Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY,
          'Stripe-Version': '2026-03-25.dahlia',
          'Idempotency-Key': (inline ? 'donazioni-carta-' : 'donazioni-test-') + data.attempt
        }
      });
      if (!response.ok) return reply({}, 502);
      const session = await response.json();
      if (session.livemode !== false || !session.client_secret) return reply({}, 502);
      return reply({ clientSecret: session.client_secret });
    } catch { return reply({}, 502); }
  }
};
