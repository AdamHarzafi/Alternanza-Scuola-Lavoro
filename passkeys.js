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
        code = byId('pair-code'), verifyCopy = byId('pair-verify-copy'), approve = byId('pair-approve'),
        nativeHelp = byId('pair-native-help'), retry = byId('pair-retry');
    let session, controller, timer;
    function cleanup() {
        clearTimeout(timer);
        controller?.abort();
        if (session?.desktop) post('/pair/cancel', {desktop:session.desktop}, {keepalive:true}).catch(() => {});
        session = null;
        approve.disabled = true;
    }
    function display(title, description, mode = 'mobile') {
        byId('passkey-heading').textContent = title;
        help.textContent = description;
        dialog.dataset.mode = mode;
        art.replaceChildren(logo);
        code.hidden = verifyCopy.hidden = approve.hidden = nativeHelp.hidden = retry.hidden = true;
        code.textContent = '';
    }
    function reset() {
        cleanup();
        controller = new AbortController();
        if (!dialog.open) dialog.showModal();
        return controller.signal;
    }
    function failure(error, signal, mode = 'desktop') {
        if (signal.aborted) return;
        cleanup();
        display(error.status === 410 ? 'Codice scaduto' : 'Accesso non disponibile',
            error.status === 410 ? 'Genera un nuovo codice sul computer.' : 'Riprova tra poco oppure accedi con email e password.', mode);
    }
    async function desktop() {
        const signal = reset();
        display('Preparo il codice…', 'Tieni a portata di mano il telefono con la tua passkey.', 'desktop');
        try {
            await load('qr.js');
            const pending = await post('/pair/start', {}, {signal});
            if (signal.aborted) return;
            session = pending;
            const url = new URL('login.html', location.href);
            url.hash = `passkey=${pending.scan}.${pending.code}`;
            const qr = qrcode(0, 'H');
            qr.addData(url.href, 'Byte');
            qr.make();
            display('Scansiona con il telefono', 'Inquadra il QR con la fotocamera. Controlla che il codice sul telefono corrisponda, poi conferma con la passkey.','desktop');
            art.innerHTML = qr.createSvgTag({cellSize:5, margin:4, scalable:true});
            const svg = art.firstElementChild;
            svg.setAttribute('role','img');
            svg.setAttribute('aria-label','Codice QR per autorizzare questo accesso');
            const mark = logo.cloneNode(true);
            mark.className = 'pk-qr-mark';
            mark.alt = '';
            mark.setAttribute('aria-hidden','true');
            art.append(mark);
            code.textContent = pending.code.slice(0,3) + ' ' + pending.code.slice(3);
            code.hidden = false;
            async function poll() {
                try {
                    if (Date.now() >= pending.expires*1000) throw {status:410};
                    const result = await post('/pair/claim', {desktop:pending.desktop}, {signal});
                    if (signal.aborted) return;
                    if (result.pending) { timer = setTimeout(poll, 1800); return; }
                    session = null;
                    display('Accesso autorizzato', 'Apro la tua dashboard…','desktop');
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
    const match = /^#passkey=([a-zA-Z0-9_-]{43})\.([0-9]{6})$/.exec(location.hash);
    if (!match) return;
    history.replaceState(null, '', location.pathname + location.search);
    const signal = reset();
    const phone = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    display('Accedi con la tua passkey', 'Conferma questo accesso dal telefono per continuare sul computer.', 'mobile');
    code.textContent = match[2].slice(0,3) + ' ' + match[2].slice(3);
    code.hidden = false;
    verifyCopy.hidden = nativeHelp.hidden = approve.hidden = false;
    approve.textContent = phone ? 'Continua' : 'Continua con passkey';
    if (!window.PublicKeyCredential) {
        help.textContent = 'Apri questo link in Safari o in un browser compatibile con le passkey.';
        verifyCopy.hidden = nativeHelp.hidden = approve.hidden = true;
        return;
    }
    let options, requestInFlight = false;
    async function authenticate(automatic = false) {
        if (!options || requestInFlight || signal.aborted) return;
        requestInFlight = true;
        approve.disabled = true;
        if (automatic) help.textContent = 'Apro la verifica sicura del telefono…';
        try {
            // Try the native iOS/Android sheet as soon as the QR page is ready.
            const assertion = SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options});
            const credential = await assertion;
            await post('/pair/approve', {scan:match[1], code:match[2], credential}, {signal});
            display('Accesso confermato', 'Puoi tornare al computer: la dashboard si sta aprendo.', 'mobile');
        } catch (error) {
            if (signal.aborted) return;
            if (error.status === 410) {
                display('Codice scaduto', 'Torna al computer e genera un nuovo codice.', 'mobile');
            } else {
                help.textContent = error.name === 'NotAllowedError'
                    ? (automatic ? 'Tocca Continua per aprire il prompt nativo e confermare con Face ID.' : 'Accesso annullato. Puoi toccare di nuovo Continua per riprovare.')
                    : 'Non è stato possibile verificare la passkey. Controlla che il codice coincida e riprova.';
                approve.textContent = 'Continua';
                approve.hidden = false;
            }
        } finally {
            requestInFlight = false;
            if (!signal.aborted && approve.isConnected) approve.disabled = false;
        }
    }
    async function prepareMobile() {
        options = null;
        approve.disabled = true;
        approve.hidden = true;
        try {
            const [, result] = await Promise.all([load('webauthn.js'), post('/pair/options', {scan:match[1]}, {signal})]);
            if (signal.aborted) return;
            options = result;
            // Safari can reject a modal WebAuthn request without a fresh tap.
            // If that happens, expose a single-tap fallback instead of leaving the scan stuck.
            authenticate(true);
        } catch (error) {
            if (signal.aborted) return;
            if (error.status === 410) {
                display('Codice scaduto', 'Torna al computer e genera un nuovo codice.', 'mobile');
            } else {
                help.textContent = 'Non riesco a preparare la passkey. Verifica la connessione e riprova.';
                approve.textContent = 'Riprova';
                approve.hidden = false;
                approve.disabled = false;
            }
        }
    }
    approve.onclick = () => {
        if (!options) { prepareMobile(); return; }
        authenticate(false);
    };
    prepareMobile();
})();
