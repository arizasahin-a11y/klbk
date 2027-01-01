// === KLBK Kalıcı Personel Oturum Yöneticisi (Öğretmen, Admin, İdareci) ===
// Kullanıcı kendi isteğiyle Çıkış yapmadığı sürece oturumu kalıcı olarak korur.
(function() {
    if (typeof window === 'undefined' || window.KlbkSession) return;

    const PERSISTENT_KEYS = [
        'klbk_isLoggedIn',
        'klbk_faaliyet_isLoggedIn',
        'klbk_faaliyet_user',
        'klbk_currentUser',
        'klbk_username',
        'klbk_name',
        'klbk_schoolName',
        'klbk_storeKey',
        'klbk_role',
        'klbk_branch',
        'klbk_gender',
        'klbk_loginTime',
        'klbk_session_token',
        'klbk_sessionToken'
    ];

    function isStudentPath() {
        const p = (window.location && window.location.pathname) ? window.location.pathname.toLowerCase() : '';
        return p.includes('ogrenci.html') || p.includes('j2k5l0p8') || p.includes('act_ogrenci') || p.includes('oeovvb');
    }

    function isStudentOrGuestRole(role, faaliyetFlag) {
        const r = String(role || '').toLowerCase().trim();
        if (r === 'student' || r === 'ogrenci' || r === 'guest') return true;
        if (String(faaliyetFlag || '').toLowerCase().trim() === 'guest') return true;
        return false;
    }

    let internalSync = false;

    const KlbkSession = {
        clearAll: function() {
            internalSync = true;
            try {
                PERSISTENT_KEYS.forEach(k => {
                    try { sessionStorage.removeItem(k); } catch (e) {}
                    try { localStorage.removeItem(k); } catch (e) {}
                });
                localStorage.removeItem('klbk_persistent_session');
                localStorage.removeItem('klbk_last_activity');
                localStorage.removeItem('klbk_token_last_refresh');
                localStorage.setItem('klbk_explicit_logout', String(Date.now()));
            } catch (e) {}
            internalSync = false;
        },

        persistFromSession: function() {
            if (internalSync || isStudentPath()) return;
            try {
                const logged = sessionStorage.getItem('klbk_isLoggedIn') === 'true' ||
                               sessionStorage.getItem('klbk_faaliyet_isLoggedIn') === 'true';
                if (!logged) return;
                const role = sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role') || 'ogretmen';
                const fFlag = sessionStorage.getItem('klbk_faaliyet_isLoggedIn');
                if (isStudentOrGuestRole(role, fFlag)) return;

                internalSync = true;
                const snap = {};
                const tok = sessionStorage.getItem('klbk_session_token') ||
                            sessionStorage.getItem('klbk_sessionToken') ||
                            localStorage.getItem('klbk_session_token') ||
                            localStorage.getItem('klbk_sessionToken') || '';
                if (tok) {
                    sessionStorage.setItem('klbk_session_token', tok);
                    sessionStorage.setItem('klbk_sessionToken', tok);
                }
                if (sessionStorage.getItem('klbk_isLoggedIn') !== 'true') {
                    sessionStorage.setItem('klbk_isLoggedIn', 'true');
                }
                if (sessionStorage.getItem('klbk_faaliyet_isLoggedIn') !== 'true') {
                    sessionStorage.setItem('klbk_faaliyet_isLoggedIn', 'true');
                }

                PERSISTENT_KEYS.forEach(k => {
                    const val = sessionStorage.getItem(k);
                    if (val !== null && val !== undefined && val !== '') {
                        snap[k] = val;
                        localStorage.setItem(k, val);
                    }
                });
                localStorage.setItem('klbk_persistent_session', JSON.stringify(snap));
            } catch (e) {}
            internalSync = false;
        },

        restoreToSession: function() {
            if (internalSync || isStudentPath()) return;
            try {
                const params = new URLSearchParams(window.location.search || '');
                if (params.get('logout') === 'true') {
                    this.clearAll();
                    return;
                }

                // Eğer sessionStorage'da zaten aktif personel oturumu varsa localStorage ile eşitle
                if (sessionStorage.getItem('klbk_isLoggedIn') === 'true') {
                    this.persistFromSession();
                    return;
                }

                let snap = null;
                const raw = localStorage.getItem('klbk_persistent_session');
                if (raw) {
                    try { snap = JSON.parse(raw); } catch (e) { snap = null; }
                }

                const lsLogged = localStorage.getItem('klbk_isLoggedIn') === 'true' ||
                                 localStorage.getItem('klbk_faaliyet_isLoggedIn') === 'true' ||
                                 (snap && (snap.klbk_isLoggedIn === 'true' || snap.klbk_currentUser || snap.klbk_role));

                if (!lsLogged) return;

                const role = (snap && snap.klbk_role) || localStorage.getItem('klbk_role') || 'ogretmen';
                const fFlag = (snap && snap.klbk_faaliyet_isLoggedIn) || localStorage.getItem('klbk_faaliyet_isLoggedIn');
                if (isStudentOrGuestRole(role, fFlag)) return;

                internalSync = true;
                if (snap && typeof snap === 'object') {
                    for (const [k, v] of Object.entries(snap)) {
                        if (v !== null && v !== undefined && v !== '') {
                            sessionStorage.setItem(k, String(v));
                        }
                    }
                }
                PERSISTENT_KEYS.forEach(k => {
                    if (!sessionStorage.getItem(k)) {
                        const lv = localStorage.getItem(k);
                        if (lv !== null && lv !== undefined && lv !== '') {
                            sessionStorage.setItem(k, lv);
                        }
                    }
                });

                const tok = sessionStorage.getItem('klbk_session_token') ||
                            sessionStorage.getItem('klbk_sessionToken') ||
                            localStorage.getItem('klbk_session_token') ||
                            localStorage.getItem('klbk_sessionToken') || '';
                if (tok) {
                    sessionStorage.setItem('klbk_session_token', tok);
                    sessionStorage.setItem('klbk_sessionToken', tok);
                    localStorage.setItem('klbk_session_token', tok);
                    localStorage.setItem('klbk_sessionToken', tok);
                }

                sessionStorage.setItem('klbk_isLoggedIn', 'true');
                sessionStorage.setItem('klbk_faaliyet_isLoggedIn', 'true');
                localStorage.setItem('klbk_isLoggedIn', 'true');
                localStorage.setItem('klbk_faaliyet_isLoggedIn', 'true');
            } catch (e) {}
            internalSync = false;
        }
    };

    window.KlbkSession = KlbkSession;
    KlbkSession.restoreToSession();

    // Hangi sayfadan giriş yapılırsa yapılsın sessionStorage'a yazılan personel oturumunu kalıcı hale getir
    try {
        const origSessionSet = Storage.prototype.setItem;
        const origLocalRemove = localStorage.removeItem.bind(localStorage);
        let syncTimer = null;

        Storage.prototype.setItem = function(key, value) {
            origSessionSet.call(this, key, value);
            if (!internalSync && this === sessionStorage && typeof key === 'string' && key.startsWith('klbk_')) {
                if (key === 'klbk_isLoggedIn' && value === 'true') {
                    KlbkSession.persistFromSession();
                } else {
                    clearTimeout(syncTimer);
                    syncTimer = setTimeout(() => KlbkSession.persistFromSession(), 30);
                }
            }
        };

        localStorage.removeItem = function(key) {
            origLocalRemove(key);
            if (!internalSync && (key === 'klbk_isLoggedIn' || key === 'klbk_persistent_session')) {
                // Açıkça çıkış yapıldığında tüm kalıcı anahtarları temizle
                KlbkSession.clearAll();
            }
        };
    } catch (e) {}

    window.addEventListener('DOMContentLoaded', () => KlbkSession.restoreToSession());
})();

// Güvenli İnternet / Ağ Engeli Koruması: Doğrudan Firebase erişimi engellenirse otomatik olarak kendi alan adımızdaki (/fb_proxy/) üzerinden bağlanır
(function() {
    if (typeof window === 'undefined' || window._klbkFbFetchPatched || typeof window.fetch !== 'function') return;
    window._klbkFbFetchPatched = true;
    const origFetch = window.fetch.bind(window);
    const FB_ORIGIN = 'https://klbk-620b0-default-rtdb.europe-west1.firebasedatabase.app';
    let preferProxy = false;
    try { preferProxy = sessionStorage.getItem('klbk_prefer_fb_proxy') === '1'; } catch (e) {}

    window.fetch = async function(input, init) {
        const urlStr = (typeof input === 'string') ? input : (input && input.url ? input.url : '');
        const isLocalhost = /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname || '');
        if (!urlStr || !urlStr.startsWith(FB_ORIGIN) || isLocalhost || !window.location.protocol.startsWith('http')) {
            return origFetch(input, init);
        }
        const proxyUrl = '/fb_proxy' + urlStr.substring(FB_ORIGIN.length);
        if (preferProxy) {
            try {
                const pRes = await origFetch(proxyUrl, init);
                if (pRes.ok || pRes.status < 500) return pRes;
            } catch (e) {}
        }
        try {
            const res = await origFetch(input, init);
            return res;
        } catch (err) {
            try {
                const fallbackRes = await origFetch(proxyUrl, init);
                if (fallbackRes.ok) {
                    preferProxy = true;
                    try { sessionStorage.setItem('klbk_prefer_fb_proxy', '1'); } catch (e) {}
                }
                return fallbackRes;
            } catch (err2) {
                throw err;
            }
        }
    };
})();

(async function() {
    const firebaseDatabaseUrl = "https://klbk-620b0-default-rtdb.europe-west1.firebasedatabase.app";
    const currentPath = window.location.pathname;

    // Ignore script execution completely for login and security_error
    if (currentPath === '/' || currentPath.endsWith('index.html') || currentPath.endsWith('404.html') || currentPath.includes('security_error') || currentPath.endsWith('master.html')) {
        return;
    }

    const urlMap = {
        '/k9x7v2m4': '/index.html',
        '/k9x7v2m4.html': '/index.html',
        '/h6t3y9w1': '/ogretmen.html',
        '/h6t3y9w1.html': '/ogretmen.html',
        '/r1p5s8q3': '/dashboard.html',
        '/r1p5s8q3.html': '/dashboard.html',
        '/n4b9v1c7': '/master.html',
        '/n4b9v1c7.html': '/master.html',
        '/j2k5l0p8': '/ogrenci.html',
        '/j2k5l0p8.html': '/ogrenci.html'
    };
    const canonicalPath = urlMap[currentPath] || currentPath;
    let dbKey = canonicalPath.startsWith('/') ? canonicalPath.substring(1) : canonicalPath;
    dbKey = dbKey.replace(/\./g, '_');

    function isAdminRoleStr(r) {
        const role = String(r || '').toLowerCase().trim();
        return role === 'admin' || role === 'master' || role === 'idareci' || role === 'mudur' || role === 'mudur_basyardimcisi' || role === 'mudur_yardimcisi';
    }

    const fastRole = (sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role') || '').toLowerCase().trim();
    const isFastAdmin = isAdminRoleStr(fastRole);
    const cachedPermRaw = localStorage.getItem('klbk_cached_app_permissions') || sessionStorage.getItem('klbk_cached_app_permissions');

    let style = null;
    let safetyTimer = null;

    function removeHideStyle() {
        const s = document.getElementById('app-permissions-style');
        if (s && s.parentNode) s.parentNode.removeChild(s);
    }

    // Yalnızca hiçbir izin önbelleği yoksa ve admin/idareci değilse kısa süreli gizleme uygula (0 ms anında açılış)
    if (!isFastAdmin && !cachedPermRaw) {
        style = document.createElement('style');
        style.id = 'app-permissions-style';
        style.innerHTML = 'body { display: none !important; }';
        document.head.appendChild(style);
        safetyTimer = setTimeout(removeHideStyle, 1200);
    }

    function applyPermissionsData(data) {
        if (!data || !data[dbKey]) return true;
        const perm = data[dbKey];

        // 1. Check Global Access
        let isAccessClosed = perm.globalAccess === false;
        if (perm.globalAccess === true && perm.expiresAt && Date.now() > perm.expiresAt) {
            isAccessClosed = true;
        }

        const role = (sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role') || '').toLowerCase().trim();
        const isAdmin = isAdminRoleStr(role);
        const currentUser = sessionStorage.getItem('klbk_currentUser') || localStorage.getItem('klbk_currentUser');

        if (isAccessClosed && !currentPath.endsWith('enter.html')) {
            const hasExplicitAssignment = currentUser && perm.assignments && perm.assignments[currentUser];
            if (!isAdmin && !hasExplicitAssignment) {
                showAccessDenied();
                return false;
            }
        }

        // 2. Check Explicit Role Overrides (Admin/İdareci/Master rollerini varsayılan olarak asla 'ogretmen'e düşürme!)
        if (currentUser && perm.assignments && perm.assignments[currentUser]) {
            const assignedRole = perm.assignments[currentUser];
            if (assignedRole && assignedRole !== 'serbest' && !isAdmin) {
                const currentSessionRole = sessionStorage.getItem('klbk_role');
                if (currentSessionRole !== assignedRole) {
                    sessionStorage.setItem('klbk_role', assignedRole);
                    window.location.reload();
                    return false;
                }
            }
        }
        return true;
    }

    // Önbellekten anında kontrol et
    if (cachedPermRaw) {
        try {
            const cachedData = JSON.parse(cachedPermRaw);
            if (!applyPermissionsData(cachedData)) return;
        } catch (e) {}
    }

    try {
        const controller = new AbortController();
        const fetchTimeout = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${firebaseDatabaseUrl}/app_store/klbk_app_permissions.json`, { signal: controller.signal });
        clearTimeout(fetchTimeout);

        if (res.ok) {
            const data = await res.json();
            const serialized = JSON.stringify(data || {});
            try {
                sessionStorage.setItem('klbk_cached_app_permissions', serialized);
                localStorage.setItem('klbk_cached_app_permissions', serialized);
            } catch (e) {}
            applyPermissionsData(data);
        }
    } catch (e) {
        console.warn("App permissions check warning:", e);
    } finally {
        if (safetyTimer) clearTimeout(safetyTimer);
        removeHideStyle();
    }

    function showAccessDenied() {
        if (safetyTimer) clearTimeout(safetyTimer);
        removeHideStyle();
        document.body.innerHTML = `
            <div style="display:flex; justify-content:center; align-items:center; height:100vh; background-color:#f8fafc; font-family:'Outfit', sans-serif; text-align:center; padding:20px;">
                <div style="background:white; padding:40px; border-radius:16px; box-shadow:0 10px 30px rgba(0,0,0,0.1); max-width:500px;">
                    <div style="font-size:3rem; color:#ef4444; margin-bottom:20px;">
                        <svg style="width:64px; height:64px; margin:0 auto;" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
                    </div>
                    <h1 style="color:#1e293b; margin-top:0;">Erişim Engellendi</h1>
                    <p style="color:#64748b; font-size:1.1rem; line-height:1.5;">Bu uygulamaya erişim engellenmiş veya erişim süresi dolmuş. Lütfen admininize danışın.</p>
                    <div style="margin-top:20px; padding:15px; background:#f1f5f9; border-radius:8px; font-weight:600; color:#334155; display:flex; align-items:center; justify-content:center; gap:10px;">
                        <span id="adminEmailText" style="color:#2563eb; user-select:all;">arizasahin@gmail.com</span>
                        <button onclick="navigator.clipboard.writeText('arizasahin@gmail.com').then(() => { this.innerHTML='Kopyalandı!'; setTimeout(() => this.innerHTML='Kopyala', 2000); })" style="background:#e2e8f0; border:none; padding:4px 8px; border-radius:4px; font-size:0.8rem; cursor:pointer; color:#475569;">Kopyala</button>
                    </div>
                    <button onclick="window.history.back()" style="margin-top:30px; background:#e2e8f0; color:#475569; border:none; padding:10px 20px; border-radius:8px; cursor:pointer; font-weight:600;">Geri Dön</button>
                </div>
            </div>
        `;
    }
})();
