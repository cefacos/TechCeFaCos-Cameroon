/**
 * auth-firebase.js — sign-in for the stand-alone /admin/ page: Google through the owner's OWN Firebase project (Authentication only, no database).
 * Firebase hands out a short-lived ID token that the SDK renews by itself; each plugin's script checks it with Firebase and lets in only the
 * owner's Google account and the ones the owner added. The Firebase web config is public by design (an identifier, not a secret).
 */
const VER = '10.12.0';
const loadScript = (src) => new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('Could not load Firebase. Check your connection.'));
    document.head.append(s);
});

export function firebaseAuth(firebaseConfig) {
    let auth = null;
    async function init() {
        if (auth) return auth;
        await loadScript(`https://www.gstatic.com/firebasejs/${VER}/firebase-app-compat.js`);
        await loadScript(`https://www.gstatic.com/firebasejs/${VER}/firebase-auth-compat.js`);
        if (!window.firebase.apps.length) window.firebase.initializeApp(firebaseConfig);
        auth = window.firebase.auth();
        return auth;
    }
    return {
        /** Shows a "Sign in with Google" button in `container`; resolves when somebody is signed in (also when they already were). */
        async signIn(container) {
            const a = await init();
            await new Promise((resolve) => {
                const unsub = a.onAuthStateChanged((user) => { if (user) { unsub(); resolve(); } });
                const btn = document.createElement('button');
                btn.type = 'button'; btn.className = 'btn btn-primary'; btn.textContent = 'Sign in with Google';
                const note = document.createElement('p'); note.className = 'text-danger small mt-2 mb-0';
                btn.addEventListener('click', async () => {
                    btn.disabled = true; note.textContent = '';
                    try { await a.signInWithPopup(new window.firebase.auth.GoogleAuthProvider()); }
                    catch (e) {
                        btn.disabled = false;
                        if (e && e.code === 'auth/unauthorized-domain') {
                            note.textContent = 'This page’s address (' + location.hostname + ') is not on your Firebase project’s authorized domains list (Authentication → Settings → Authorized domains). Add it there, with and without “www.”, or run the Admin installer again from the builder. ';
                            if (firebaseConfig && firebaseConfig.projectId) { const a2 = document.createElement('a'); a2.href = 'https://console.firebase.google.com/project/' + encodeURIComponent(firebaseConfig.projectId) + '/authentication/settings'; a2.target = '_blank'; a2.rel = 'noopener'; a2.textContent = 'Open the Firebase setting'; note.append(a2); }
                        }
                        else if (e && e.code === 'auth/operation-not-allowed') note.textContent = 'Google sign-in is not switched on in your Firebase project (Authentication → Sign-in method → Google → Enable).';
                        else if (e && e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') note.textContent = 'Sign-in failed: ' + (e && e.message || e);
                    }
                });
                container.replaceChildren(btn, note);
            });
        },
        getToken: async () => (auth && auth.currentUser ? auth.currentUser.getIdToken() : ''),
        email: () => (auth && auth.currentUser && auth.currentUser.email) || '',
        signOut: async () => { if (auth) await auth.signOut(); },
        /** For a plugin whose script belongs to another Google account: a Google account chooser on a second Firebase session (the page's own sign-in stays), resolving with that account's ID token. */
        async otherAccount(container) {
            await init();
            const app = window.firebase.apps.find((x) => x.name === 'other') || window.firebase.initializeApp(firebaseConfig, 'other');
            const a2 = app.auth();
            return new Promise((resolve) => {
                const btn = document.createElement('button');
                btn.type = 'button'; btn.className = 'btn btn-primary'; btn.textContent = 'Sign in with another Google account';
                const note = document.createElement('p'); note.className = 'text-danger small mt-2 mb-0';
                btn.addEventListener('click', async () => {
                    btn.disabled = true; note.textContent = '';
                    try {
                        const provider = new window.firebase.auth.GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
                        const cred = await a2.signInWithPopup(provider);
                        resolve(await cred.user.getIdToken());
                    } catch (e) {
                        btn.disabled = false;
                        if (e && e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') note.textContent = 'Sign-in failed: ' + (e && e.message || e);
                    }
                });
                container.replaceChildren(btn, note);
            });
        },
    };
}
