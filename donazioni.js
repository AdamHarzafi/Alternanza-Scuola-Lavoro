(() => {
  const service = 'https://harzafi-donazioni-test.allorasonoadam.workers.dev';
  const form = document.getElementById('stripe-trial');
  const amounts = form.querySelector('fieldset');
  const submit = form.querySelector('[type=submit]');
  const back = document.getElementById('trial-back');
  const panel = document.getElementById('trial-card');
  const status = document.getElementById('trial-status');
  let key, library, stripe, elements, card, attempt, busy = false;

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

  function chooseAmount() {
    card?.destroy();
    card = elements = null;
    panel.hidden = back.hidden = true;
    amounts.disabled = submit.disabled = false;
    submit.textContent = 'Continua';
  }

  async function configure() {
    try {
      const response = await fetch(service + '/config', { credentials: 'omit' });
      if (!response.ok) return;
      key = (await response.json()).publishableKey;
      if (!key?.startsWith('pk_test_')) return;
      form.previousElementSibling.textContent = 'Simula una donazione con dati fittizi e una carta di prova. Nessun importo verrà addebitato.';
      form.hidden = false;
    } catch { /* The static page reports availability when the service is offline. */ }
  }

  async function showCard(amount) {
    const Stripe = await loadStripe();
    stripe ||= Stripe(key, { locale: 'it' });
    attempt ||= crypto.randomUUID();
    const response = await fetch(service + '/intent', {
      method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount, attempt })
    });
    if (!response.ok) throw new Error('Intent unavailable');
    const { clientSecret } = await response.json();
    const fontUrl = new URL('fonts/SF-Pro-Variable-latin.woff2', document.baseURI).href;
    elements = stripe.elements({
      clientSecret,
      fonts: [{ family: 'SF Pro Text', src: `url("${fontUrl}") format("woff2")`, weight: '100 900' }],
      appearance: {
        theme: 'stripe',
        variables: { fontFamily: '"SF Pro Text", -apple-system, system-ui, sans-serif', colorPrimary: '#006bd6', borderRadius: '12px' }
      }
    });
    card = elements.create('payment', {
      wallets: { applePay: 'never', googlePay: 'never', link: 'never' },
      fields: { billingDetails: { name: 'never', email: 'never', address: 'if_required' } }
    });
    const mountedCard = card;
    card.once('ready', () => {
      if (card !== mountedCard) return;
      status.textContent = '';
      submit.disabled = false;
    });
    card.on('loaderror', () => {
      if (card !== mountedCard) return;
      chooseAmount();
      status.textContent = 'Impossibile caricare i campi della carta. Riprova.';
    });
    panel.hidden = back.hidden = false;
    submit.textContent = 'Conferma la prova da ' + (amount / 100) + ' €';
    card.mount('#card-fields');
  }

  amounts.addEventListener('change', () => { attempt = null; });
  back.addEventListener('click', () => {
    if (busy) return;
    chooseAmount();
    attempt = null;
    status.textContent = '';
    amounts.querySelector(':checked').focus();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || submit.disabled) return;
    busy = true;
    submit.disabled = true;
    back.disabled = true;
    const confirming = Boolean(card);
    try {
      if (!confirming) {
        amounts.disabled = true;
        status.textContent = 'Caricamento dei campi della carta…';
        await showCard(Number(amounts.querySelector(':checked').value));
      } else {
        status.textContent = 'Conferma in corso…';
        const { error, paymentIntent } = await stripe.confirmPayment({
          elements, redirect: 'if_required',
          confirmParams: {
            payment_method_data: {
              billing_details: {
                name: [form.elements.givenName, form.elements.familyName].map(field => field.value.trim()).join(' '),
                email: form.elements.email.value.trim()
              }
            }
          }
        });
        if (error) {
          status.textContent = error.message || 'Controlla i dati della carta e riprova.';
          return;
        }
        card.destroy();
        card = elements = null;
        form.hidden = true;
        status.textContent = paymentIntent?.status === 'succeeded'
          ? 'Prova completata. Nessun addebito effettuato.'
          : 'La prova è in elaborazione. Nessun addebito reale.';
      }
    } catch {
      if (!confirming) chooseAmount();
      status.textContent = 'Servizio temporaneamente non disponibile. Riprova.';
    } finally {
      if (confirming) submit.disabled = false;
      back.disabled = false;
      busy = false;
    }
  });
  configure();
})();
