(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    // Hosted API may be set explicitly in the deployment HTML. Never read it from a QR or URL parameter.
    const api = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
        ? '/api/passkeys' : 'https://harzafi-fsl-passkeys.allorasonoadam.workers.dev';
    const scripts = new Map();
    function load(file) {
        if (!scripts.has(file)) scripts.set(file, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'src/passkeys/' + file;
            script.onload = resolve;
            script.onerror = () => { scripts.delete(file); script.remove(); reject(new Error('offline')); };
            document.head.append(script);
        }));
        return scripts.get(file);
    }
    async function post(route, data, { signal, token, keepalive } = {}) {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = 'Bearer ' + token;
        const response = await fetch(api + route, {method:'POST', headers, body:JSON.stringify(data), signal,
            keepalive, credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', redirect:'error'});
        if (!response.ok) throw Object.assign(new Error('service'), { status:response.status });
        return response.status === 204 ? null : response.json();
    }
    const enroll = byId('passkey-register');
    if (enroll) {
        const status = byId('passkey-enroll-status');
        enroll.onclick = async () => {
            if (!window.PublicKeyCredential) { status.textContent = 'Questo dispositivo non supporta le passkey.'; return; }
            enroll.disabled = true;
            status.textContent = 'Preparo la passkey…';
            try {
                await load('webauthn.js');
                const user = window.HarzafiSession.auth.currentUser;
                if (!user || user.isAnonymous) throw { status:401 };
                const token = await user.getIdToken();
                const { options, ticket } = await post('/enroll/start', {}, { token });
                const credential = await SimpleWebAuthnBrowser.startRegistration({optionsJSON: options});
                await post('/enroll/finish', { ticket, credential }, { token });
                status.textContent = 'Passkey creata. Puoi usarla per accedere al registro.';
            } catch (error) {
                status.textContent = error.status === 401 ? 'Per creare la passkey, accedi di nuovo con email e password e riapri queste impostazioni.'
                    : error.name === 'NotAllowedError' ? 'Creazione annullata. Puoi riprovare.'
                    : 'Impossibile creare la passkey. Riprova tra poco.';
            } finally { enroll.disabled = false; }
        };
        return;
    }
    const dialog = byId('passkey-dialog');
    if (!dialog) return;
    const art = byId('passkey-art'), logo = art.firstElementChild, help = byId('passkey-help'),
        code = byId('pair-code'), form = byId('pair-form'), retry = byId('pair-retry');
    let session, controller, timer;
    function cleanup() {
        clearTimeout(timer);
        controller?.abort();
        if (session?.desktop) post('/pair/cancel', {desktop:session.desktop}, {keepalive:true}).catch(() => {});
        session = null;
        form.reset();
    }
    function display(title, description) {
        byId('passkey-heading').textContent = title;
        help.textContent = description;
        art.replaceChildren(logo);
        form.hidden = code.hidden = retry.hidden = true;
        code.textContent = '';
    }
    function reset() {
        cleanup();
        controller = new AbortController();
        if (!dialog.open) dialog.showModal();
        return controller.signal;
    }
    function failure(error, signal) {
        if (signal.aborted) return;
        cleanup();
        display(error.status === 410 ? 'Codice scaduto' : 'Accesso non disponibile',
            error.status === 410 ? 'Genera un nuovo codice sul computer.' : 'Riprova tra poco oppure accedi con email e password.');
    }
    async function desktop() {
        const signal = reset();
        display('Preparo il codice…', 'Tieni a portata di mano il telefono con la tua passkey.');
        try {
            await load('qr.js');
            const pending = await post('/pair/start', {}, {signal});
            if (signal.aborted) return;
            session = pending;
            const url = new URL('login.html', location.href);
            url.hash = 'passkey=' + pending.scan;
            const qr = qrcode(0, 'M');
            qr.addData(url.href, 'Byte');
            qr.make();
            display('Inquadra con il telefono', 'Apri la fotocamera e inquadra il QR. Sul telefono inserisci queste sei cifre e conferma con la tua passkey.');
            art.innerHTML = qr.createSvgTag({cellSize:4, margin:16, scalable:true});
            const svg = art.firstElementChild;
            svg.setAttribute('role','img');
            svg.setAttribute('aria-label','Codice QR per autorizzare questo accesso');
            code.textContent = pending.code.slice(0,3) + ' ' + pending.code.slice(3);
            code.hidden = false;
            async function poll() {
                try {
                    if (Date.now() >= pending.expires*1000) throw {status:410};
                    const result = await post('/pair/claim', {desktop:pending.desktop}, {signal});
                    if (signal.aborted) return;
                    if (result.pending) { timer = setTimeout(poll, 1800); return; }
                    session = null;
                    display('Accesso autorizzato', 'Apro la tua dashboard…');
                    const {user} = await window.auth.signInWithCustomToken(result.token);
                    if (signal.aborted) { if (window.auth.currentUser?.uid === user.uid) await window.auth.signOut(); return; }
                    sessionStorage.removeItem('harzafi_access_notice_uid');
                    entraNelPortale(user.displayName || 'Utente');
                } catch (error) { if (!signal.aborted) { failure(error,signal); retry.hidden=false; } }
            }
            timer = setTimeout(poll, 1200);
        } catch (error) { if (!signal.aborted) { failure(error,signal); retry.hidden=false; } }
    }
    byId('passkey-open').onclick = desktop;
    retry.onclick = desktop;
    byId('passkey-close').onclick = byId('pair-back').onclick = () => dialog.close();
    dialog.addEventListener('close', cleanup);
    window.addEventListener('pagehide', cleanup);
    const match = /^#passkey=([a-zA-Z0-9_-]{43})$/.exec(location.hash);
    if (!match) return;
    history.replaceState(null, '', location.pathname + location.search);
    const signal = reset();
    display('Autorizza il computer', 'Inserisci le sei cifre che vedi sul tuo computer, poi usa la passkey del tuo account FSL.');
    if (!window.PublicKeyCredential) { help.textContent = 'Apri il link con un browser che supporta le passkey.'; return; }
    form.hidden = false;
    form.onsubmit = async event => {
        event.preventDefault();
        const button = form.querySelector('button');
        if (button.disabled) return;
        button.disabled = true;
        try {
            await load('webauthn.js');
            const options = await post('/pair/options', {scan:match[1]}, {signal});
            const credential = await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options});
            await post('/pair/approve', {scan:match[1], code:byId('pair-input').value, credential}, {signal});
            display('Computer autorizzato', 'Puoi chiudere questa pagina. La dashboard si aprirà sul computer.');
        } catch (error) {
            if (!signal.aborted) {
                if (error.status === 410) failure(error,signal);
                else help.textContent = error.name === 'NotAllowedError' ? 'Conferma annullata. Puoi riprovare.'
                    : 'Verifica le sei cifre e usa una passkey registrata nelle impostazioni di Harzafi FSL.';
            }
        } finally { button.disabled = false; }
    };
})();
