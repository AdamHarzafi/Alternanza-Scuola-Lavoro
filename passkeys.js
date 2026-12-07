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
    const confirmModal = byId('forgot-sheet-modal');
    const recoveryHeader = byId('recovery-heading')?.closest('.hid-modal-header');
    const confirmHeader = byId('passkey-confirm-header');
    const recoveryView = byId('shared-otp-view');
    const confirmView = byId('passkey-confirm-view');
    const status = byId('passkey-login-status');
    let controller, authRequestPromise, keepResultOnDialogClose = false;
    let pendingLogin = null, confirmationBusy = false;
    function matchRecoveryFrame() {
        const recoveryContent = confirmModal?.querySelector('.modal-content');
        if (!recoveryContent) return {width:0, height:0};
        const firstStep = byId('otp-step-1'), successStep = byId('otp-step-3');
        const firstDisplay = firstStep?.style.display, successDisplay = successStep?.style.display;
        const recoveryHeaderHidden = recoveryHeader?.hidden, recoveryViewHidden = recoveryView?.hidden;
        const confirmHeaderHidden = confirmHeader?.hidden, confirmViewHidden = confirmView?.hidden;
        const previousWidth = recoveryContent.style.width;
        const previousHeight = recoveryContent.style.height;
        if (recoveryHeader) recoveryHeader.hidden = false;
        if (recoveryView) recoveryView.hidden = false;
        if (confirmHeader) confirmHeader.hidden = true;
        if (confirmView) confirmView.hidden = true;
        recoveryContent.style.width = '';
        recoveryContent.style.height = 'auto';
        if (firstStep) firstStep.style.display = 'block';
        if (successStep) successStep.style.display = 'none';
        const frame = {width: recoveryContent.offsetWidth, height: recoveryContent.offsetHeight};
        if (firstStep) firstStep.style.display = firstDisplay;
        if (successStep) successStep.style.display = successDisplay;
        recoveryContent.style.width = previousWidth;
        recoveryContent.style.height = previousHeight;
        if (recoveryHeader) recoveryHeader.hidden = recoveryHeaderHidden;
        if (recoveryView) recoveryView.hidden = recoveryViewHidden;
        if (confirmHeader) confirmHeader.hidden = confirmHeaderHidden;
        if (confirmView) confirmView.hidden = confirmViewHidden;
        if (frame.width > 0 && frame.height > 0) {
            recoveryContent.style.width = `${frame.width}px`;
            recoveryContent.style.height = `${frame.height}px`;
            dialog.style.width = `${frame.width}px`;
            dialog.style.height = `${frame.height}px`;
        }
        return frame;
    }
    async function closePasskeyDialog() {
        if (!dialog.open || dialog.dataset.state === 'closing') return;
        controller?.abort();
        window.SimpleWebAuthnBrowser?.WebAuthnAbortService?.cancelCeremony();
        dialog.dataset.state = 'closing';
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            await new Promise(resolve => setTimeout(resolve, 220));
        }
        if (dialog.open) dialog.close();
    }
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
        matchRecoveryFrame();
        if (!dialog.open) {
            dialog.showModal();
            requestAnimationFrame(matchRecoveryFrame);
        }
        return controller.signal;
    }
    function clearPortalState() {
        for (const key of ['harzafi_user', 'harzafi_user_uid', 'harzafi_user_role', 'harzafi_student_profile_id']) {
            sessionStorage.removeItem(key);
        }
    }
    function initialsOf(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        const first = value => Array.from(value)[0] || '';
        return (first(parts[0] || 'H') + (parts.length > 1 ? first(parts.at(-1)) : '')).toLocaleUpperCase('it-IT');
    }
    async function resolveIdentity(user) {
        let profile = null, preferences = {};
        const settings = window.HarzafiAccountSettings;
        const preferenceModel = window.HarzafiAccountPreferences;
        if (settings?.loadProfile && window.db) {
            try { profile = await settings.loadProfile(window.db, user); } catch (_) { /* use the Firebase account name */ }
        }
        if (preferenceModel?.load && window.db) {
            try { preferences = await preferenceModel.load(window.db, user); } catch (_) { /* photo and custom name are optional */ }
        }
        let identity;
        if (profile && settings?.describe) {
            try { identity = settings.describe(user, profile, preferences); } catch (_) { /* fall back below */ }
        }
        const name = identity?.name || user.displayName?.trim() || user.email?.split('@')[0] || 'Account Harzafi';
        const photo = typeof identity?.photoData === 'string' ? identity.photoData : preferences.photoData;
        return {
            name,
            initials: identity?.initials || initialsOf(name),
            photoData: typeof photo === 'string' && photo.length <= 180000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo) ? photo : '',
            role: identity?.role || profile?.role || '',
            profileId: identity?.profileId || profile?.id || '',
            email: user.email?.trim().toLowerCase() || ''
        };
    }
    function showConfirmation(flow) {
        const frame = matchRecoveryFrame();
        const confirmationSheet = confirmModal.querySelector('.modal-content');
        if (confirmationSheet && frame.height > 0) confirmationSheet.style.height = `${frame.height}px`;
        const identity = flow.identity;
        byId('passkey-confirm-name').textContent = identity.name;
        byId('passkey-confirm-initials').textContent = identity.initials || 'H';
        const photo = byId('passkey-confirm-photo'), initials = byId('passkey-confirm-initials');
        photo.onerror = () => { photo.hidden = true; initials.hidden = false; };
        if (identity.photoData) {
            photo.src = identity.photoData;
            photo.hidden = false;
            initials.hidden = true;
        } else {
            photo.removeAttribute('src');
            photo.hidden = true;
            initials.hidden = false;
        }
        if (status) { status.hidden = true; status.textContent = ''; }
        recoveryHeader.hidden = true;
        recoveryView.hidden = true;
        confirmHeader.hidden = false;
        confirmView.hidden = false;
        confirmModal.setAttribute('aria-labelledby', 'passkey-confirm-title');
        confirmModal.classList.add('passkey-confirm-mode');
        requestAnimationFrame(() => confirmModal.classList.add('active'));
    }
    function restoreRecoverySheet() {
        confirmModal.classList.remove('active', 'passkey-confirm-mode', 'is-closing');
        confirmHeader.hidden = true;
        confirmView.hidden = true;
        recoveryHeader.hidden = false;
        recoveryView.hidden = false;
        confirmModal.setAttribute('aria-labelledby', 'recovery-heading');
    }
    async function dismissConfirmation() {
        confirmModal.classList.add('is-closing');
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (!reduced) await new Promise(resolve => setTimeout(resolve, 290));
        restoreRecoverySheet();
    }
    function signOutPending(flow) {
        clearPortalState();
        if (flow && window.auth?.currentUser?.uid === flow.user.uid) {
            Promise.resolve(window.auth.signOut()).catch(() => {});
        }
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
            const flow = {user, identity: null};
            pendingLogin = flow;
            clearPortalState();
            flow.identity = await resolveIdentity(user);
            if (signal.aborted) {
                signOutPending(flow);
                pendingLogin = null;
                return;
            }
            displaySuccess();
            byId('passkey-heading').textContent = 'Verifica completata';
            help.textContent = 'Conferma per continuare sul web.';
            await new Promise(resolve => setTimeout(resolve, 420));
            if (signal.aborted) {
                signOutPending(flow);
                pendingLogin = null;
                return;
            }
            keepResultOnDialogClose = true;
            dialog.dataset.state = 'closing';
            await new Promise(resolve => setTimeout(resolve, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220));
            if (dialog.open) dialog.close();
            controller = null;
            showConfirmation(flow);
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
    byId('passkey-close').onclick = closePasskeyDialog;
    dialog.addEventListener('cancel', event => {
        event.preventDefault();
        closePasskeyDialog();
    });
    byId('passkey-confirm-continue').onclick = async () => {
        if (!pendingLogin || confirmationBusy) return;
        const flow = pendingLogin;
        confirmationBusy = true;
        byId('passkey-confirm-continue').disabled = true;
        byId('passkey-confirm-decline').disabled = true;
        await dismissConfirmation();
        pendingLogin = null;
        confirmationBusy = false;
        if (window.auth?.currentUser?.uid !== flow.user.uid) {
            signOutPending(flow);
            if (status) { status.textContent = 'La sessione non è più attiva. Riprova ad accedere.'; status.hidden = false; }
            return;
        }
        sessionStorage.removeItem('harzafi_access_notice_uid');
        const profile = flow.identity.role && flow.identity.profileId
            ? {email: flow.identity.email, role: flow.identity.role, id: flow.identity.profileId}
            : null;
        entraNelPortale(flow.identity.name, profile);
    };
    async function rejectConfirmation() {
        if (!pendingLogin || confirmationBusy) return;
        const flow = pendingLogin;
        confirmationBusy = true;
        byId('passkey-confirm-continue').disabled = true;
        byId('passkey-confirm-decline').disabled = true;
        pendingLogin = null;
        signOutPending(flow);
        await dismissConfirmation();
        confirmationBusy = false;
        byId('passkey-confirm-continue').disabled = false;
        byId('passkey-confirm-decline').disabled = false;
        if (status) {
            status.textContent = 'Richiesta rifiutata. Non hai effettuato l’accesso.';
            status.hidden = false;
        }
    }
    byId('passkey-confirm-decline').onclick = rejectConfirmation;
    byId('passkey-confirm-close').onclick = rejectConfirmation;
    let resizeFrame = 0;
    window.addEventListener('resize', () => {
        if (!dialog.open && !confirmModal.classList.contains('active')) return;
        cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
            const frame = matchRecoveryFrame();
            if (confirmModal.classList.contains('active') && frame.height > 0) {
                confirmModal.querySelector('.modal-content').style.height = `${frame.height}px`;
            }
        });
    }, {passive:true});
    document.fonts?.ready?.then(() => {
        if (!dialog.open && !confirmModal.classList.contains('active')) return;
        const frame = matchRecoveryFrame();
        if (confirmModal.classList.contains('active') && frame.height > 0) {
            confirmModal.querySelector('.modal-content').style.height = `${frame.height}px`;
        }
    });
    function cleanup() {
        controller?.abort();
        window.SimpleWebAuthnBrowser?.WebAuthnAbortService?.cancelCeremony();
        if (pendingLogin) {
            const flow = pendingLogin;
            pendingLogin = null;
            signOutPending(flow);
        }
    }
    dialog.addEventListener('close', () => {
        if (keepResultOnDialogClose) {
            keepResultOnDialogClose = false;
            window.SimpleWebAuthnBrowser?.WebAuthnAbortService?.cancelCeremony();
            return;
        }
        cleanup();
    });
    window.addEventListener('pagehide', cleanup);
})();
