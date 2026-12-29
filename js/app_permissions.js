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
    // Hide body initially to prevent flashing unauthorized content
    const style = document.createElement('style');
    style.id = 'app-permissions-style';
    style.innerHTML = 'body { display: none !important; }';
    document.head.appendChild(style);

    function removeHideStyle() {
        const s = document.getElementById('app-permissions-style');
        if (s && s.parentNode) s.parentNode.removeChild(s);
    }
    // Fail-safe: Asla 1.5 saniyeden fazla body'yi gizli tutma (özellikle mobil Safari ve zayıf bağlantılar için)
    const safetyTimer = setTimeout(removeHideStyle, 1500);

    const firebaseDatabaseUrl = "https://klbk-620b0-default-rtdb.europe-west1.firebasedatabase.app";
    const currentPath = window.location.pathname;
    
    // Ignore script execution completely for login and security_error
    if (currentPath === '/' || currentPath.endsWith('index.html') || currentPath.endsWith('security_error.html') || currentPath.endsWith('master.html')) {
        clearTimeout(safetyTimer);
        removeHideStyle();
        return;
    }

    // İdareci / Admin hesaplarında veya yakın zamanda doğrulanmış önbellek varsa body'yi hiç bekletmeden anında göster (arka planda izinleri yine güncelle)
    const fastRole = (sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role') || '').toLowerCase().trim();
    const isFastAdmin = fastRole === 'admin' || fastRole === 'master' || fastRole === 'idareci' || fastRole === 'mudur' || fastRole === 'mudur_basyardimcisi' || fastRole === 'mudur_yardimcisi';
    const cachedPermRaw = sessionStorage.getItem('klbk_cached_app_permissions');
    if (isFastAdmin || cachedPermRaw) {
        clearTimeout(safetyTimer);
        removeHideStyle();
    }

    try {
        const controller = new AbortController();
        const fetchTimeout = setTimeout(() => controller.abort(), 2500);
        const res = await fetch(`${firebaseDatabaseUrl}/app_store/klbk_app_permissions.json?_=${Date.now()}`, { signal: controller.signal });
        clearTimeout(fetchTimeout);

        if (res.ok) {
            const data = await res.json();
            try { sessionStorage.setItem('klbk_cached_app_permissions', JSON.stringify(data || {})); } catch (e) {}
            
            // Map obfuscated Vercel URLs to their canonical HTML files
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
            
            let dbKey = canonicalPath;
            if (dbKey.startsWith('/')) dbKey = dbKey.substring(1);
            dbKey = dbKey.replace(/\./g, '_');
            
            if (data && data[dbKey]) {
                const perm = data[dbKey];
                
                // 1. Check Global Access
                let isAccessClosed = perm.globalAccess === false;
                
                // Check if access has expired
                if (perm.globalAccess === true && perm.expiresAt && Date.now() > perm.expiresAt) {
                    isAccessClosed = true;
                }

                if (isAccessClosed) {
                    if (!currentPath.endsWith('enter.html')) {
                        const role = (sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role') || '').toLowerCase().trim();
                        const isAdmin = role === 'admin' || role === 'master' || role === 'idareci' || role === 'mudur' || role === 'mudur_basyardimcisi' || role === 'mudur_yardimcisi';
                        const currentUser = sessionStorage.getItem('klbk_currentUser') || localStorage.getItem('klbk_currentUser');
                        const hasExplicitAssignment = currentUser && perm.assignments && perm.assignments[currentUser];

                        if (!isAdmin && !hasExplicitAssignment) {
                            showAccessDenied();
                            return; // Stop execution
                        }
                    }
                }

                // 2. Check Role Overrides
                const currentUser = sessionStorage.getItem('klbk_currentUser') || localStorage.getItem('klbk_currentUser');
                if (currentUser) {
                    const assignedRole = (perm.assignments && perm.assignments[currentUser]) ? perm.assignments[currentUser] : 'ogretmen';
                    if (assignedRole !== 'serbest') {
                        const currentSessionRole = sessionStorage.getItem('klbk_role');
                        if (currentSessionRole !== assignedRole) {
                            sessionStorage.setItem('klbk_role', assignedRole); // Override role for this session context
                            window.location.reload(); // Force reload to ensure UI renders with the correct restricted role
                            return; // Stop execution
                        }
                    }
                }
            }
        }
    } catch (e) {
        console.error("App permissions check failed:", e);
        // On failure, we fail open (allow access based on normal auth)
    } finally {
        clearTimeout(safetyTimer);
        removeHideStyle();
    }

    function showAccessDenied() {
        clearTimeout(safetyTimer);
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