(() => {
  const service = 'https://harzafi-donazioni-test.allorasonoadam.workers.dev';
  const form = document.getElementById('stripe-trial');
  const fields = form.querySelector('fieldset');
  const status = document.getElementById('trial-status');
  const container = document.getElementById('stripe-checkout');
  let key, library, checkout, attempt;

  function loadStripe() {
    if (!library) {
      library = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://js.stripe.com/dahlia/stripe.js';
        script.onload = () => resolve(window.Stripe);
        script.onerror = () => { script.remove(); reject(new Error('Stripe unavailable')); };
        document.head.append(script);
      }).catch(error => { library = null; throw error; });
    }
    return library;
  }

  async function configure() {
    try {
      const response = await fetch(service + '/config', { credentials: 'omit' });
      if (!response.ok) return;
      key = (await response.json()).publishableKey;
      if (!key?.startsWith('pk_test_')) return;
      form.previousElementSibling.textContent = 'Prova una donazione con Stripe. Usa solo dati di test: nessun importo verrà addebitato.';
      form.hidden = false;
    } catch { /* The static page still reports that donations are unavailable. */ }
  }

  form.addEventListener('change', () => { attempt = null; });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (fields.disabled || !key?.startsWith('pk_test_')) return;
    const amount = Number(new FormData(form).get('amount'));
    attempt ||= crypto.randomUUID();
    fields.disabled = true;
    status.textContent = 'Apertura del pagamento di prova…';
    try {
      const Stripe = await loadStripe();
      const response = await fetch(service + '/session', {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, attempt })
      });
      if (!response.ok) throw new Error('Session unavailable');
      const { clientSecret } = await response.json();
      checkout = await Stripe(key).createEmbeddedCheckoutPage({
        fetchClientSecret: async () => clientSecret,
        onComplete() {
          checkout.destroy();
          checkout = null;
          container.hidden = true;
          status.textContent = 'Prova completata. Nessun addebito effettuato.';
        }
      });
      container.hidden = false;
      checkout.mount(container);
      form.hidden = true;
      status.textContent = 'Carta di prova: 4242 4242 4242 4242. Usa una scadenza futura e un CVC di tre cifre.';
      container.scrollIntoView({ block: 'start' });
    } catch {
      checkout?.destroy();
      checkout = null;
      container.hidden = true;
      fields.disabled = false;
      status.textContent = 'Il pagamento di prova non si è aperto. Riprova tra poco.';
    }
  });
  configure();
})();
