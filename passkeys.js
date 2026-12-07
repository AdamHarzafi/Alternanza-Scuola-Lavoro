(() => {
    'use strict';
    const byId = id => document.getElementById(id);
    // Keep the API origin fixed: it must never be supplied by a link, QR code, or URL parameter.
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
        retry = byId('pair-retry'), trigger = byId('passkey-open');
    let controller, authRequestPromise;
    function display(title, description, mode = 'desktop', state = 'waiting') {
        byId('passkey-heading').textContent = title;
        help.textContent = description;
        dialog.dataset.mode = mode;
        dialog.dataset.state = state;
        art.replaceChildren(logo);
        retry.hidden = true;
    }
    function displaySuccess() {
        display('Accesso completato', 'Verifica confermata. La dashboard FSL si apre tra poco.', 'desktop', 'success');
        art.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="m12 24 8 8 16-17" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    }
    function reset() {
        controller?.abort();
        controller = new AbortController();
        if (!dialog.open) dialog.showModal();
        return controller.signal;
    }
    function prepareAuthentication(force = false) {
        if (force || !authRequestPromise) {
            authRequestPromise = Promise.all([load('webauthn.js'), post('/auth/start', {})])
                .then(([, result]) => result)
                .catch(error => { authRequestPromise = null; throw error; });
        }
        return authRequestPromise.then(pending => {
            if (pending.expires * 1000 <= Date.now() + 10000) {
                authRequestPromise = null;
                return prepareAuthentication(true);
            }
            return pending;
        });
    }
    function warmAuthentication() {
        if (window.PublicKeyCredential) prepareAuthentication().catch(() => {});
    }
    async function desktop(force = false) {
        const signal = reset();
        display('Accedi con passkey', 'Conferma nella finestra sicura del browser. Per usare il telefono, scegli un altro dispositivo e inquadra il QR mostrato dal browser.', 'desktop');
        if (!window.PublicKeyCredential) {
            help.textContent = 'Questo browser non supporta le passkey. Puoi accedere con email e password.';
            return;
        }
        try {
            const pending = await prepareAuthentication(force);
            if (signal.aborted) return;
            // WebAuthn runs in the browser's native passkey UI. For phone sign-in, its
            // hybrid transport creates the QR and securely relays the signed assertion.
            const assertion = SimpleWebAuthnBrowser.startAuthentication({optionsJSON:pending.options});
            const credential = await assertion;
            if (signal.aborted) return;
            const result = await post('/auth/finish', {ticket:pending.ticket, credential}, {signal});
            if (signal.aborted) return;
            authRequestPromise = null;
            const {user} = await window.auth.signInWithCustomToken(result.token);
            if (signal.aborted) {
                if (window.auth.currentUser?.uid === user.uid) await window.auth.signOut();
                return;
            }
            displaySuccess();
            await new Promise(resolve => setTimeout(resolve, 680));
            if (signal.aborted) {
                if (window.auth.currentUser?.uid === user.uid) await window.auth.signOut();
                return;
            }
            sessionStorage.removeItem('harzafi_access_notice_uid');
            entraNelPortale(user.displayName || 'Utente');
        } catch (error) {
            if (signal.aborted) return;
            authRequestPromise = null;
            display(error.status === 410 ? 'Richiesta scaduta'
                : error.name === 'NotAllowedError' ? 'Accesso non completato' : 'Passkey non disponibile',
                error.status === 410 ? 'La richiesta è scaduta. Riprova per aprirne una nuova.'
                    : error.name === 'NotAllowedError' ? 'La verifica è stata annullata. Puoi riprovare.'
                    : 'Non è stato possibile verificare la passkey. Controlla che il dispositivo sia sbloccato e riprova.', 'desktop');
            retry.hidden = false;
        }
    }
    trigger.addEventListener('pointerenter', warmAuthentication, {passive:true});
    trigger.addEventListener('pointerdown', warmAuthentication, {passive:true});
    trigger.addEventListener('focus', warmAuthentication);
    trigger.onclick = () => desktop();
    retry.onclick = () => desktop(true);
    byId('passkey-close').onclick = () => dialog.close();
    function cleanup() {
        controller?.abort();
        window.SimpleWebAuthnBrowser?.WebAuthnAbortService?.cancelCeremony();
    }
    dialog.addEventListener('close', cleanup);
    window.addEventListener('pagehide', cleanup);
})();
