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

/**
 * Data Storage & Management Module
 * Manages school settings, classes, students, and classrooms using LocalStorage
 */

// --- PERSISTENT STAFF SESSION RESTORATION (NO AUTO-LOGOUT FOR TEACHER/ADMIN/IDARECI) ---
const FIREBASE_SESSION_TIMEOUT_MS = 10 * 365 * 24 * 60 * 60 * 1000; // 10 yıl (Kullanıcı çıkış yapana kadar kalıcı)

(function() {
    if (window.KlbkSession && typeof window.KlbkSession.restoreToSession === 'function') {
        window.KlbkSession.restoreToSession();
        return;
    }

    // Öğrenci sayfalarında (obfuscated veya değil) personel oturumu geri yükleme yapma
    const path = (window.location.pathname || '').toLowerCase();
    const isStudentPage = path.includes('ogrenci.html') || path.includes('j2k5l0p8') || path.includes('act_ogrenci') || path.includes('oeovvb');
    if (isStudentPage) return;

    const params = new URLSearchParams(window.location.search || '');
    if (params.get('logout') === 'true') return;

    const PERSISTENT_KEYS = [
        'klbk_isLoggedIn', 'klbk_faaliyet_isLoggedIn', 'klbk_faaliyet_user',
        'klbk_currentUser', 'klbk_username', 'klbk_name', 'klbk_schoolName',
        'klbk_storeKey', 'klbk_role', 'klbk_branch', 'klbk_gender',
        'klbk_loginTime', 'klbk_session_token', 'klbk_sessionToken'
    ];

    if (sessionStorage.getItem('klbk_isLoggedIn') !== 'true') {
        const persistent = localStorage.getItem('klbk_persistent_session');
        const lsLogged = localStorage.getItem('klbk_isLoggedIn') === 'true' || !!persistent;
        if (lsLogged) {
            try {
                const data = persistent ? JSON.parse(persistent) : {};
                const role = String(data.klbk_role || localStorage.getItem('klbk_role') || 'ogretmen').toLowerCase().trim();
                if (role === 'student' || role === 'ogrenci') return;

                for (const [key, value] of Object.entries(data)) {
                    if (value !== null && value !== undefined && value !== '') {
                        sessionStorage.setItem(key, String(value));
                    }
                }
                PERSISTENT_KEYS.forEach(k => {
                    if (!sessionStorage.getItem(k)) {
                        const lv = localStorage.getItem(k);
                        if (lv !== null && lv !== undefined && lv !== '') sessionStorage.setItem(k, lv);
                    }
                });
                const tok = sessionStorage.getItem('klbk_session_token') ||
                            sessionStorage.getItem('klbk_sessionToken') ||
                            localStorage.getItem('klbk_session_token') ||
                            localStorage.getItem('klbk_sessionToken') || '';
                if (tok) {
                    sessionStorage.setItem('klbk_session_token', tok);
                    sessionStorage.setItem('klbk_sessionToken', tok);
                }
                sessionStorage.setItem('klbk_isLoggedIn', 'true');
                sessionStorage.setItem('klbk_faaliyet_isLoggedIn', 'true');
            } catch (e) {
                console.error("Persistent session restoration failed", e);
            }
        }
    } else {
        try {
            const role = String(sessionStorage.getItem('klbk_role') || 'ogretmen').toLowerCase().trim();
            if (role !== 'student' && role !== 'ogrenci') {
                const snap = {};
                PERSISTENT_KEYS.forEach(k => {
                    const v = sessionStorage.getItem(k);
                    if (v !== null && v !== undefined && v !== '') {
                        snap[k] = v;
                        localStorage.setItem(k, v);
                    }
                });
                localStorage.setItem('klbk_persistent_session', JSON.stringify(snap));
            }
        } catch (e) {}
    }
})();

// Default initial state
const initialState = {
    school: {
        name: '',
        academicYear: '',
        principal: '',
        vicePrincipal: '',
        classCount: '',   // Sınıf Sayısı
        roomCount: '',    // Derslik Sayısı
        gradeLevels: [],  // [9, 10, 11, 12]
        subjects: [],     // ['Matematik', 'Fizik']
        defaultTimes: {
            studentLocationMinutes: 20,
            studentExamEndHideMinutes: 30,
            teacherExamRemovalMinutes: 5,
            branchTeacherExamRemovalMinutes: 120,
            examFilesActiveMinutes: 3,
            defaultExamDuration: 40,
            defaultScreenViewLimit: 8
        }
    },
    students: [],         // Array of student objects
    classrooms: [],       // Array of classroom layout objects
    examSessions: []      // Array of configured exam sessions
};

const DataManager = {
    FIREBASE_SESSION_TIMEOUT_MS: 10 * 365 * 24 * 60 * 60 * 1000, // 10 yıl (Kullanıcı çıkış yapana kadar kalıcı)

    logout: function (reason = 'manual') {
        try {
            if (window.KlbkSession && typeof window.KlbkSession.clearAll === 'function') {
                window.KlbkSession.clearAll();
            }
            sessionStorage.clear();
            const keysToRemove = [
                'klbk_isLoggedIn',
                'klbk_faaliyet_isLoggedIn',
                'klbk_faaliyet_user',
                'klbk_username',
                'klbk_currentUser',
                'klbk_name',
                'klbk_role',
                'klbk_gender',
                'klbk_loginTime',
                'klbk_session_token',
                'klbk_sessionToken',
                'klbk_storeKey',
                'klbk_schoolName',
                'klbk_branch',
                'klbk_persistent_session',
                'klbk_last_activity',
                'klbk_token_last_refresh'
            ];
            keysToRemove.forEach(k => localStorage.removeItem(k));
            localStorage.setItem('klbk_explicit_logout', String(Date.now()));
        } catch(e) {}

        const targetUrl = `/enter.html?logout=true&reason=${encodeURIComponent(reason)}`;
        if (window.location.pathname.endsWith('enter.html')) {
            window.location.search = `?logout=true&reason=${encodeURIComponent(reason)}`;
        } else {
            window.location.href = targetUrl;
        }
    },

    // Cloud Configuration (Firebase DB & Google Drive Storage)
    firebaseDatabaseUrl: "https://klbk-620b0-default-rtdb.europe-west1.firebasedatabase.app", 
    gasStorageUrl: "https://script.google.com/macros/s/AKfycbxWfXx_5MUhIZ5fB8B1_1lHiyGBUCKReC1OT_kWcsGM1D2AicF8r9rhhx13I6fGDfQJBw/exec",
    gasRootFolderUrl: "https://drive.google.com/drive/folders/1FxaFgR0bLxPJte6nPxixYIub6BSuIcrR?usp=sharing",
    _gasConfigCache: null,
    _memoryData: null,
    _isCloudLoaded: false,

    // Helper to format teacher names as "Proper SURNAME" (e.g., Ali Rıza ŞAHİN)
    formatTeacherName: function (name) {
        if (!name) return "";
        // Clean multiple spaces and trim
        const cleanName = name.trim().replace(/\s+/g, ' ');
        const parts = cleanName.split(' ');
        if (parts.length === 0) return "";
        
        if (parts.length === 1) {
            // Single word - treat as surname if it's all that's provided
            return parts[0].toLocaleUpperCase('tr-TR');
        }

        const surname = parts.pop().toLocaleUpperCase('tr-TR');
        const firstNames = parts.map(n => {
            if (!n) return "";
            // Proper Case: First letter Upper, rest Lower
            return n.charAt(0).toLocaleUpperCase('tr-TR') + n.slice(1).toLocaleLowerCase('tr-TR');
        }).join(" ");

        return `${firstNames} ${surname}`;
    },

    // Get Key
    _getStorageKey: function () {
        const storeKey = sessionStorage.getItem('klbk_storeKey') || localStorage.getItem('klbk_storeKey');
        if (storeKey) return storeKey;
        const user = sessionStorage.getItem('klbk_currentUser') || localStorage.getItem('klbk_currentUser') || 'admin';
        return `klbk_data_${user}`;
    },

    // Firebase prohibited keys: . $ # [ ] /
    sanitizeFirebaseKey: function (key) {
        if (key === null || key === undefined) return "unknown";
        // Ensure it's a string and replace forbidden characters
        return String(key).replace(/[\.\$\#\[\]\/]/g, '_');
    },

    _deepSanitizeKeys: function (obj) {
        if (obj === null || typeof obj !== 'object') return obj;

        if (Array.isArray(obj)) {
            return obj.map(item => DataManager._deepSanitizeKeys(item));
        }

        const sanitized = {};
        for (let key in obj) {
            const safeKey = DataManager.sanitizeFirebaseKey(key);
            sanitized[safeKey] = DataManager._deepSanitizeKeys(obj[key]);
        }
        return sanitized;
    },

    getSanitizedSubjectMetadata: function (session, subjectName) {
        if (!session || !session.subjectMetadata) return {};
        const safeKey = this.sanitizeFirebaseKey(subjectName);
        
        // Try sanitized key first (new standard)
        if (session.subjectMetadata[safeKey]) return session.subjectMetadata[safeKey];
        
        // Fallback to unsanitized key (legacy support - may contain dots)
        // This allows existing data to be read even before it is re-saved with safe keys
        if (session.subjectMetadata[subjectName]) return session.subjectMetadata[subjectName];
        
        return {};
    },

    // Koltuk (room.seats) nesnelerindeki tekrarlı öğrenci dersler dizisini temizleyerek JSON boyutunu %52 küçültür
    _stripRedundantSeatFields: function (storeObj) {
        if (!storeObj || !storeObj.examSessions) return false;
        let stripped = false;
        const sessions = Array.isArray(storeObj.examSessions)
            ? storeObj.examSessions
            : Object.values(storeObj.examSessions);
        sessions.forEach(ses => {
            if (!ses || !Array.isArray(ses.results)) return;
            ses.results.forEach(rm => {
                if (!rm || !rm.seats || typeof rm.seats !== 'object') return;
                Object.values(rm.seats).forEach(seat => {
                    if (!seat || typeof seat !== 'object') return;
                    if (seat.dersler !== undefined) {
                        delete seat.dersler;
                        stripped = true;
                    }
                    if (seat.student && seat.student.dersler !== undefined) {
                        delete seat.student.dersler;
                        stripped = true;
                    }
                });
            });
        });
        return stripped;
    },

    // LocalStorage'da hazır veri varsa ağ beklemeksizin belleğe anında yükler (Stale-While-Revalidate)
    hydrateFromLocalCache: function () {
        if (this._memoryData) return true;
        try {
            const key = this._getStorageKey();
            const local = localStorage.getItem(key);
            if (local) {
                const parsed = JSON.parse(local);
                if (parsed && typeof parsed === 'object') {
                    this._stripRedundantSeatFields(parsed);
                    this._memoryData = parsed;
                    this._isCloudLoaded = true;
                    return true;
                }
            }
        } catch (e) {}
        return false;
    },

    // Hafif değişiklik kontrolü: 4 MB tam veriyi indirmeden sadece oturum sayısını/anahtarlarını veya tek bir alanı kontrol eder
    checkExamSessionsSignature: async function () {
        try {
            const key = encodeURIComponent(this._getStorageKey());
            const res = await fetch(`${this.firebaseDatabaseUrl}/app_store/${key}/examSessions.json?shallow=true&t=${Date.now()}`);
            if (!res.ok) return null;
            const shallow = await res.json();
            return JSON.stringify(shallow || {});
        } catch (e) {
            return null;
        }
    },

    // Initialize Cloud Data (Must be called on page load)
    initCloud: async function (isSilent = false) {
        if (this._initCloudInProgress && this._initCloudPromise) {
            return this._initCloudPromise;
        }
        this._initCloudInProgress = true;
        this._initCloudPromise = (async () => {
            const key = this._getStorageKey();
            let explicitEmptyCloud = false;
            const wasLoadedBefore = this._isCloudLoaded;
            try {
                const encodedKey = encodeURIComponent(key);
                const res = await fetch(`${this.firebaseDatabaseUrl}/app_store/${encodedKey}.json?t=${Date.now()}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data) { 
                        // Race Condition Check: Don't overwrite memory if a local change just happened
                        const lastLocal = parseInt(localStorage.getItem('klbk_lastLocalChange') || '0');
                        if (Date.now() - lastLocal < 5000) {
                            return;
                        }

                        this._stripRedundantSeatFields(data);
                        this._memoryData = data;
                        this._isCloudLoaded = true;
                        try { localStorage.setItem(key, JSON.stringify(data)); } catch (e) {}
                        if (!wasLoadedBefore && !isSilent) {
                            console.log("%c CLOUD SUCCESS: Loaded data for " + key, "background: #22c55e; color: white; padding: 2px 5px;");
                        }
                        this._migrateDateFormats(); 
                        return;
                    } else {
                        explicitEmptyCloud = true;
                    }
                }
            } catch (e) {
                if (!isSilent) console.error("Cloud fetch failed for:", key, e);
            }

            if (!isSilent) console.log("Checking LocalStorage fallback for:", key);
            // Fallback to LocalStorage if cloud fails
            const local = localStorage.getItem(key);
            if (local) {
                try {
                    this._memoryData = JSON.parse(local);
                    this._isCloudLoaded = true;
                    if (!wasLoadedBefore && !isSilent) {
                        console.log("Offline mode: Loaded data from local storage for:", key);
                    }
                    this._migrateDateFormats();
                    return;
                } catch (e) { 
                    if (!isSilent) console.error("Local storage parse failed:", e);
                }
            }

            // Final fallback: Initial state
            this._memoryData = JSON.parse(JSON.stringify(initialState));
            if (explicitEmptyCloud) {
                this._isCloudLoaded = true;
                if (!isSilent) console.log("Cloud explicitly reported empty data. Safe to start fresh.");
            } else if (!isSilent) {
                console.error("Network/Auth failed and no local backup! Locking saves to prevent data wipe.");
                if (typeof Swal !== 'undefined') Swal.fire('Bağlantı Hatası', 'Sunucuya bağlanılamadı. Veri kaybını önlemek için sistem salt okunur modda açıldı.', 'warning');
            }
        })().finally(() => {
            this._initCloudInProgress = false;
            this._initCloudPromise = null;
        });
        return this._initCloudPromise;
    },

    // Sync Memory Data to Cloud
    _syncToCloud: async function (data) {
        const key = this._getStorageKey();
        try {
            // Validate data before sync
            if (!data) throw new Error("Sync attempts with null data");
            
            // Koltuk içi tekrarlı dersler dizisini buluta göndermeden önce temizle (~2 MB tasarruf)
            this._stripRedundantSeatFields(data);
            // Deep copy to strip any non-serializable properties (functions, DOM refs, etc)
            // This often fixes 400 Bad Request errors in Firebase
            // Recursive deep sanitize all keys to prevent 400 errors from dots/slashes/etc
            const cleanData = this._deepSanitizeKeys(data);
            
            // Add session token for authentication
            let sessionToken = sessionStorage.getItem('klbk_sessionToken') ||
                               sessionStorage.getItem('klbk_session_token') ||
                               localStorage.getItem('klbk_session_token') ||
                               localStorage.getItem('klbk_sessionToken');
            
            const registerOrRenewToken = async (tok) => {
                const username = sessionStorage.getItem('klbk_currentUser') || localStorage.getItem('klbk_currentUser') || sessionStorage.getItem('klbk_name') || 'staff';
                const role = sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role') || 'ogretmen';
                await fetch(`${this.firebaseDatabaseUrl}/app_store/active_sessions/${tok}.json`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        token: tok,
                        username: username,
                        role: role,
                        storeKey: key,
                        timestamp: Date.now(),
                        expiresAt: Date.now() + FIREBASE_SESSION_TIMEOUT_MS
                    })
                });
            };

            // AUTO-RECOVERY: If token is missing, generate & register a persistent token
            if (!sessionToken) {
                sessionToken = 'auto_' + Math.random().toString(36).substring(2) + '_' + Date.now();
                sessionStorage.setItem('klbk_sessionToken', sessionToken);
                sessionStorage.setItem('klbk_session_token', sessionToken);
                localStorage.setItem('klbk_sessionToken', sessionToken);
                localStorage.setItem('klbk_session_token', sessionToken);
                try { await registerOrRenewToken(sessionToken); } catch (e) { console.error('Auto-recovery token registration failed', e); }
            } else {
                sessionStorage.setItem('klbk_sessionToken', sessionToken);
                sessionStorage.setItem('klbk_session_token', sessionToken);
            }

            if (sessionToken) {
                cleanData._sessionToken = sessionToken;
            }
            
            const payload = JSON.stringify(cleanData);
            
            if (!payload || payload === "{}") {
                console.warn("Syncing empty or invalid object skipped");
                return;
            }

            // URL encode the key to handle Turkish characters in the path safely
            const encodedKey = encodeURIComponent(key);
            let res = await fetch(`${this.firebaseDatabaseUrl}/app_store/${encodedKey}.json`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json; charset=utf-8'
                },
                body: payload
            });

            if (!res.ok) {
                let errText = await res.text();
                let serverMsg = errText;
                try {
                    const errObj = JSON.parse(errText);
                    if (errObj.error) serverMsg = errObj.error;
                } catch(e) {}

                // Firebase token süresi dolmuşsa kullanıcıyı sistemden ATMA; token'ı arka planda yenileyip kaydı otomatik tekrar dene!
                const isAuthError = res.status === 401 || res.status === 403 || 
                                    /permission_denied|unauthorized|expired/i.test(serverMsg);
                if (isAuthError && sessionToken) {
                    console.warn("Firebase token süresi yenileniyor, kayıt tekrar deneniyor...");
                    try {
                        await registerOrRenewToken(sessionToken);
                        const retryRes = await fetch(`${this.firebaseDatabaseUrl}/app_store/${encodedKey}.json`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json; charset=utf-8' },
                            body: payload
                        });
                        if (retryRes.ok) {
                            res = retryRes;
                        } else {
                            errText = await retryRes.text();
                            serverMsg = errText;
                        }
                    } catch (renewErr) {
                        console.error("Token yenileme başarısız:", renewErr);
                    }
                }

                if (!res.ok) {
                    const errMsg = `Firebase Kayıt Hatası (${res.status}): ${serverMsg}`;
                    console.error(errMsg, "Key:", key);
                    
                    // Extract keys with forbidden characters for debugging
                    const findForbiddenKeys = (obj, path = '') => {
                        let forbidden = [];
                        for (let k in obj) {
                            if (/[\.\$\#\[\]\/]/.test(k)) {
                                forbidden.push(`${path}${k}`);
                            }
                            if (obj[k] && typeof obj[k] === 'object' && obj[k] !== null && !Array.isArray(obj[k])) {
                                forbidden = forbidden.concat(findForbiddenKeys(obj[k], `${path}${k} -> `));
                            }
                        }
                        return forbidden;
                    };

                    const issues = findForbiddenKeys(cleanData);
                    if (issues.length > 0) {
                        console.warn("Tespit edilen geçersiz anahtarlar:", issues);
                    }

                    if (window.Swal) {
                        Swal.fire({
                            title: 'Bulut Eşitleme Hatası',
                            html: `Verileriniz buluta kaydedilemedi.<br><br><b>Hata:</b> ${serverMsg}<br><br>${issues.length > 0 ? `<b>Geçersiz Karakter İçeren Anahtarlar:</b><br><small>${issues.join('<br>')}</small>` : 'Lütfen internetinizi veya veri formatını kontrol edin.'}`,
                            icon: 'error'
                        });
                    }
                }
            }

            if (res.ok) {
                console.log("Data successfully synced to cloud for:", key);
                try {
                    localStorage.setItem('klbk_last_activity', Date.now().toString());
                    if (sessionToken) {
                        const now = Date.now();
                        const lastRefresh = parseInt(sessionStorage.getItem('klbk_token_last_refresh') || '0', 10);
                        if (now - lastRefresh > 15 * 60 * 1000) {
                            sessionStorage.setItem('klbk_token_last_refresh', now.toString());
                            fetch(`${this.firebaseDatabaseUrl}/app_store/active_sessions/${sessionToken}/expiresAt.json`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(now + FIREBASE_SESSION_TIMEOUT_MS)
                            }).catch(() => {});
                        }
                    }
                } catch(e) {}
            }
        } catch (e) {
            console.error("Cloud sync failed for:", key, e);
            if (window.Swal) {
                Swal.fire('Bağlantı Hatası', 'Buluta erişilemiyor veya veri hatası oluştu. Lütfen internetinizi kontrol edin.', 'warning');
            }
        }
    },

    // Helper to safely format paths for cloud buckets (removes special chars & turkish chars)
    sanitizeSupabaseString: function (str) {
        if (!str) return '';
        const trMap = {
            'ç': 'c', 'Ç': 'C', 'ğ': 'g', 'Ğ': 'G',
            'ı': 'i', 'I': 'I', 'İ': 'I',
            'ö': 'o', 'Ö': 'O', 'ş': 's', 'Ş': 'S',
            'ü': 'u', 'Ü': 'U', ' ': '_'
        };
        let s = '';
        for (let char of str) s += trMap[char] || char;
        // Keep only alphanumeric, dot, hyphen, underscore safely
        return s.replace(/[^a-zA-Z0-9.\-_]/g, '');
    },

    // --- Cloud Storage (Google Drive via Apps Script + Server Proxy) ---
    _resolveGasStorageConfig: async function () {
        if (this._gasConfigCache && (Date.now() - this._gasConfigCache.ts < 5 * 60 * 1000)) {
            return this._gasConfigCache;
        }
        let gasUrl = this.gasStorageUrl;
        let rootFolderUrl = this.gasRootFolderUrl;
        try {
            const res = await fetch(`${this.firebaseDatabaseUrl}/app_store/du_store/settings.json`);
            if (res.ok) {
                const settings = await res.json();
                if (settings && typeof settings === 'object') {
                    const candidateGas = String(settings.gasUrl || '').trim();
                    const candidateRoot = String(settings.rootFolderUrl || '').trim();
                    if (candidateGas && candidateGas.includes('script.google.com/macros/')) {
                        gasUrl = candidateGas;
                    }
                    if (candidateRoot) {
                        rootFolderUrl = candidateRoot;
                    }
                }
            }
        } catch (e) {
            console.warn("Varsayılan GAS depolama yapılandırması kullanılıyor:", e);
        }
        this._gasConfigCache = { gasUrl, rootFolderUrl, ts: Date.now() };
        return this._gasConfigCache;
    },

    _callGasStorage: async function (gasUrl, payload) {
        const cleanGasUrl = String(gasUrl || '').trim().replace(/\s+/g, '');
        const bodyStr = JSON.stringify(payload);
        const isHttpOrigin = typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:');

        // Vercel Serverless gövde sınırı ~4.5 MB olduğu için 3.8 MB altı dosyalarda önce kendi /api/drive_proxy rotamızı kullan (CORS ve 302 engellerini tamamen aşar)
        if (isHttpOrigin && bodyStr.length <= 3800000) {
            try {
                const proxyRes = await fetch('/api/drive_proxy', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ gasUrl: cleanGasUrl, payload })
                });
                if (proxyRes.status !== 413 && proxyRes.status !== 404 && proxyRes.status !== 502 && proxyRes.status !== 504) {
                    const proxyText = await proxyRes.text();
                    try {
                        return JSON.parse(proxyText);
                    } catch (_) {}
                }
            } catch (proxyErr) {
                console.warn('Drive proxy fallback to direct Apps Script:', proxyErr);
            }
        }

        // Büyük dosyalarda (> ~2.8 MB ham boyut) veya yerel ortamda text/plain (CORS simple request, preflight tetiklemez) ile doğrudan Apps Script'e gönder
        const directRes = await fetch(cleanGasUrl, {
            method: 'POST',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: bodyStr
        });
        const rawText = await directRes.text();
        try {
            return JSON.parse(rawText);
        } catch (e) {
            if (directRes.status === 413) {
                throw new Error('Dosya boyutu bulut yükleme sınırını aşıyor. Lütfen dosyayı küçültüp tekrar deneyin.');
            }
            if (rawText && (rawText.includes('accounts.google.com') || rawText.includes('<html'))) {
                throw new Error('Google Drive bağlantı hatası (HTTP ' + directRes.status + '). Lütfen bulut ayarlarındaki Apps Script adresini kontrol edin.');
            }
            throw new Error('Bulut sunucusundan geçersiz yanıt alındı (HTTP ' + directRes.status + ').');
        }
    },

    uploadFileToSupabase: async function (file) {
        if (!file) return null;

        const currentUser = sessionStorage.getItem('klbk_currentUser') || 'unknown';
        const cleanUser = this.sanitizeSupabaseString(currentUser);
        let cleanName = this.sanitizeSupabaseString(file.name);
        const uniqueFileName = `${cleanUser}_${cleanName}`;

        const base64Data = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                const raw = String(reader.result || '');
                const commaIdx = raw.indexOf(',');
                resolve(commaIdx >= 0 ? raw.slice(commaIdx + 1) : raw);
            };
            reader.onerror = error => reject(error);
            reader.readAsDataURL(file);
        });

        try {
            const { gasUrl, rootFolderUrl } = await this._resolveGasStorageConfig();
            const ext = (file.name || '').split('.').pop().toLowerCase();
            const extMimeMap = {
                mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac',
                mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', avi: 'video/x-msvideo', mkv: 'video/x-matroska',
                pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp'
            };
            const resolvedMime = file.type || extMimeMap[ext] || 'application/octet-stream';

            const payload = {
                action: 'upload',
                rootFolderUrl: rootFolderUrl || '',
                assignmentFolder: 'KLBK_Soru_ve_Medya_Dosyalari',
                classFolder: cleanUser || 'Ogretmenler',
                fileName: uniqueFileName,
                mimeType: resolvedMime,
                base64Data: base64Data,
                fileData: base64Data
            };

            const data = await this._callGasStorage(gasUrl, payload);
            if (data && (data.ok || data.success)) {
                let fileId = data.fileId || '';
                if (!fileId && (data.fileUrl || data.url)) {
                    const idMatch = String(data.fileUrl || data.url).match(/\/d\/([a-zA-Z0-9_-]+)/) ||
                                    String(data.fileUrl || data.url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
                    if (idMatch) fileId = idMatch[1];
                }
                const finalUrl = fileId
                    ? `https://drive.google.com/uc?id=${fileId}&export=download`
                    : (data.url || data.fileUrl);

                // Buluttan Dosya Seç listesinde görünebilmesi için dosya kataloğuna kaydet
                const safeKey = this.sanitizeFirebaseKey(uniqueFileName);
                const metaRecord = {
                    name: uniqueFileName,
                    url: finalUrl,
                    fileId: fileId,
                    mimeType: resolvedMime,
                    owner: cleanUser,
                    created_at: new Date().toLocaleString('tr-TR'),
                    timestamp: Date.now()
                };
                try {
                    const isHttpOrigin = typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
                    let savedViaApi = false;
                    if (isHttpOrigin) {
                        const regRes = await fetch('/api/cloud_files', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ op: 'register', ...metaRecord })
                        });
                        savedViaApi = regRes.ok;
                    }
                    if (!savedViaApi) {
                        await fetch(`${this.firebaseDatabaseUrl}/app_store/du_store/teacher_files/${encodeURIComponent(safeKey)}.json`, {
                            method: 'PUT',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(metaRecord)
                        });
                    }
                } catch (metaErr) {
                    console.warn('Bulut dosya kataloğu kaydı atlandı:', metaErr);
                }

                return finalUrl;
            } else {
                throw new Error((data && data.error) || 'Dosya Google Drive bulutuna yüklenemedi.');
            }
        } catch (e) {
            console.error("GAS Upload Error:", e);
            throw e;
        }
    },

    deleteSupabaseFile: async function (fileName) {
        try {
            const safeKey = this.sanitizeFirebaseKey(fileName);
            let fileId = '';
            const isHttpOrigin = typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:');

            if (isHttpOrigin) {
                try {
                    const apiRes = await fetch('/api/cloud_files', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ op: 'delete', name: fileName })
                    });
                    if (apiRes.ok) {
                        const apiJson = await apiRes.json();
                        if (apiJson && apiJson.fileId) fileId = apiJson.fileId;
                    }
                } catch (_) {}
            }

            if (!fileId) {
                try {
                    const recRes = await fetch(`${this.firebaseDatabaseUrl}/app_store/du_store/teacher_files/${encodeURIComponent(safeKey)}.json`);
                    if (recRes.ok) {
                        const rec = await recRes.json();
                        if (rec && rec.fileId) fileId = rec.fileId;
                    }
                    await fetch(`${this.firebaseDatabaseUrl}/app_store/du_store/teacher_files/${encodeURIComponent(safeKey)}.json`, {
                        method: 'DELETE'
                    });
                } catch (_) {}
            }

            if (fileId) {
                try {
                    const { gasUrl } = await this._resolveGasStorageConfig();
                    await this._callGasStorage(gasUrl, { action: 'delete', fileId, fileName });
                } catch (gasDelErr) {
                    console.warn('Drive çöp kutusuna taşıma uyarısı:', gasDelErr);
                }
            }

            return true;
        } catch (e) {
            console.error("GAS Delete Error:", e);
            throw e;
        }
    },

    listSupabaseFiles: async function (teacherOnly = false) {
        const currentUser = sessionStorage.getItem('klbk_currentUser') || '';

        try {
            let rawList = [];
            const isHttpOrigin = typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
            let loadedFromApi = false;

            if (isHttpOrigin) {
                try {
                    const apiRes = await fetch('/api/cloud_files');
                    if (apiRes.ok) {
                        const apiJson = await apiRes.json();
                        if (apiJson && apiJson.ok && Array.isArray(apiJson.files)) {
                            rawList = apiJson.files;
                            loadedFromApi = true;
                        }
                    }
                } catch (_) {}
            }

            if (!loadedFromApi) {
                const fbRes = await fetch(`${this.firebaseDatabaseUrl}/app_store/du_store/teacher_files.json`);
                if (fbRes.ok) {
                    const fbMap = await fbRes.json();
                    if (fbMap && typeof fbMap === 'object') {
                        rawList = Object.values(fbMap).filter(Boolean).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
                    }
                }
            }

            let mappedFiles = rawList.map(f => ({
                name: f.name,
                url: f.url,
                fileId: f.fileId || '',
                created_at: f.created_at || ''
            })).filter(f => f.name && f.url);

            if (teacherOnly && currentUser) {
                const searchPrefix = this.sanitizeSupabaseString(currentUser) + '_';
                mappedFiles = mappedFiles.filter(f => f.name.startsWith(searchPrefix));
            }

            return mappedFiles;
        } catch (e) {
            console.error("GAS List Error:", e);
            throw e;
        }
    },

    // Internal Method: Get Full Data Store (Returns Memory)
    _getData: function () {
        // Ensure core structure always exists to prevent crashes
        const base = JSON.parse(JSON.stringify(initialState));
        if (!this._memoryData) {
            try {
                const key = this._getStorageKey();
                const local = localStorage.getItem(key);
                if (local) {
                    this._memoryData = JSON.parse(local);
                }
            } catch (e) {}
        }
        if (!this._memoryData) {
            return base;
        }

        const data = this._memoryData;
        
        // --- DATA HARDENING: Ensure core keys are Arrays (Firebase fallback) ---
        // If Firebase saved these as objects (0:..., 1:...), convert back to arrays
        const ensureArray = (val) => {
            if (!val) return [];
            if (Array.isArray(val)) return val;
            return Object.values(val);
        };

        return { 
            ...base, 
            ...data,
            students: ensureArray(data.students),
            classrooms: ensureArray(data.classrooms),
            examSessions: ensureArray(data.examSessions)
        };
    },

    // Internal Method: Save Full Data Store (Updates Memory & Triggers Sync)
    _saveData: function (data) {
        if (!this._isCloudLoaded) {
            console.error("CRITICAL ERROR: Attempted to save data before cloud was fully loaded! Blocking save to prevent data wipe.");
            if (typeof Swal !== 'undefined') Swal.fire('Hata', 'Veritabanı tam yüklenmeden kayıt yapılamaz!', 'error');
            return;
        }
        // Always sanitize before storing anywhere (memory, local, or cloud)
        // to ensure consistency across all storage layers.
        const cleanData = this._deepSanitizeKeys(data);
        this._memoryData = cleanData;
        const key = this._getStorageKey();
        localStorage.setItem(key, JSON.stringify(cleanData));
        this._syncToCloud(cleanData);
    },

    // --- School API ---
    getSchoolSettings: function () {
        return this._getData().school;
    },

    saveSchoolSettings: function (settingsObj) {
        const data = this._getData();
        const oldName = data.school.name;
        data.school = { ...data.school, ...settingsObj };
        this._saveData(data);

        // Sync new school name back to Master DB if it was changed
        if (settingsObj.name && oldName !== settingsObj.name) {
            this._updateMasterSchoolName(settingsObj.name);
        }
    },

    // Sync school name changes from the dashboard back to the root Master DB
    _updateMasterSchoolName: async function (newName) {
        const storeKey = this._getStorageKey();
        try {
            const res = await fetch(`${this.firebaseDatabaseUrl}/app_store/klbk_users.json?_t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                const usersDb = await res.json();
                if (usersDb) {
                    let updated = false;

                    for (const [uname, user] of Object.entries(usersDb)) {
                        if (uname === 'admin') continue;
                        const userStoreKey = user.storeKey || `klbk_data_${uname}`;
                        if (userStoreKey === storeKey && user.schoolName !== newName) {
                            user.schoolName = newName;
                            updated = true;
                        }
                    }

                    if (updated) {
                        await fetch(`${this.firebaseDatabaseUrl}/app_store/klbk_users.json`, {
                            method: 'PUT',
                            headers: {
                                'Content-Type': 'application/json'
                            },
                            body: JSON.stringify(usersDb)
                        });
                        console.log("Master school name updated for related users.");
                        sessionStorage.setItem('klbk_schoolName', newName); // Local cache sync
                    }
                }
            }
        } catch (e) {
            console.error("Failed to update master school name", e);
        }
    },

    getClassRoomMappings: function () {
        return this._getData().classRoomMappings || {};
    },

    getClassDeviceMappings: function () {
        return this._getData().classDeviceMappings || {};
    },

    // --- Sınıf Öğretmeni Eşleştirmeleri ---
    getClassTeacherMappings: function () {
        return this._getData().classTeacherMappings || {};
    },

    getSanitizedClassTeacherMapping: function (className) {
        const mappings = this.getClassTeacherMappings();
        const safeKey = this.sanitizeFirebaseKey(className);
        if (mappings[safeKey]) return mappings[safeKey];
        if (mappings[className]) return mappings[className];
        return null;
    },

    saveClassTeacherMapping: function (className, teacherName) {
        let data = this._getData();
        if (!data.classTeacherMappings) data.classTeacherMappings = {};
        const safeKey = this.sanitizeFirebaseKey(className);
        if (teacherName) {
            data.classTeacherMappings[safeKey] = teacherName;
            if (safeKey !== className && data.classTeacherMappings[className]) {
                delete data.classTeacherMappings[className];
            }
        } else {
            delete data.classTeacherMappings[safeKey];
            if (safeKey !== className) delete data.classTeacherMappings[className];
        }
        this._saveData(data);
    },

    getSanitizedClassDeviceMapping: function (className) {
        const mappings = this.getClassDeviceMappings();
        const safeKey = this.sanitizeFirebaseKey(className);
        if (mappings[safeKey]) return mappings[safeKey];
        if (mappings[className]) return mappings[className];
        return null;
    },

    saveClassDeviceMapping: function (className, deviceId) {
        let data = this._getData();
        if (!data.classDeviceMappings) data.classDeviceMappings = {};
        const safeKey = this.sanitizeFirebaseKey(className);
        if (deviceId) {
            data.classDeviceMappings[safeKey] = deviceId;
        } else {
            delete data.classDeviceMappings[safeKey];
        }
        this._saveData(data);
    },

    // Atomically swap device codes between two classes (single save, no race condition)
    swapClassDeviceMappings: function (class1, class2) {
        let data = this._getData();
        if (!data.classDeviceMappings) data.classDeviceMappings = {};
        const key1 = this.sanitizeFirebaseKey(class1);
        const key2 = this.sanitizeFirebaseKey(class2);
        const id1 = data.classDeviceMappings[key1] || data.classDeviceMappings[class1] || '';
        const id2 = data.classDeviceMappings[key2] || data.classDeviceMappings[class2] || '';
        // Clean up any legacy keys
        delete data.classDeviceMappings[class1];
        delete data.classDeviceMappings[class2];
        if (id2) data.classDeviceMappings[key1] = id2;
        else delete data.classDeviceMappings[key1];
        if (id1) data.classDeviceMappings[key2] = id1;
        else delete data.classDeviceMappings[key2];
        this._saveData(data);
        return { id1, id2 };
    },

    getSanitizedClassRoomMapping: function (className) {
        const mappings = this.getClassRoomMappings();
        const safeKey = this.sanitizeFirebaseKey(className);
        
        // 1. Check sanitized key
        if (mappings[safeKey]) return mappings[safeKey];
        // 2. Fallback to original key
        if (mappings[className]) return mappings[className];
        
        return null;
    },

    saveClassRoomMapping: function (className, roomName) {
        const data = this._getData();
        if (!data.classRoomMappings) data.classRoomMappings = {};
        const safeKey = this.sanitizeFirebaseKey(className);

        if (roomName) {
            data.classRoomMappings[safeKey] = roomName;
            // Also cleanup legacy key if it exists and is different from safeKey
            if (safeKey !== className && data.classRoomMappings[className]) {
                delete data.classRoomMappings[className];
            }
        } else {
            delete data.classRoomMappings[safeKey];
            if (safeKey !== className) delete data.classRoomMappings[className];
        }
        this._saveData(data);
    },

    // --- Students API ---
    isInvalidStudentRecord: function (student) {
        if (!student) return true;
        const name = String(student.name || '').trim();
        const normName = name.toLocaleUpperCase('tr-TR');
        const no = String(student.no ?? student.ogrNo ?? '').trim();

        // 1. İsim veya numara boş
        if (!name || !no) return true;

        // 2. İsimde hiç harf yoksa (sadece sayılar, noktalama işaretleri vb.)
        if (!/[a-zA-ZçğıöşüÇĞİÖŞÜ]/.test(name)) return true;

        // 3. e-Okul / Excel rapor özet veya altbilgi satırları
        const invalidPhrases = [
            'ÖĞRENCİ SAYISI', 'OGRENCI SAYISI',
            'ERKEK ÖĞRENCİ', 'ERKEK OGRENCI',
            'KIZ ÖĞRENCİ', 'KIZ OGRENCI',
            'TOPLAM ÖĞRENCİ', 'TOPLAM OGRENCI',
            'GENEL TOPLAM', 'TOPLAM SAYI',
            'RAPOR TARİHİ', 'RAPOR TARIHI',
            'DÜZENLEYEN', 'DUZENLEYEN',
            'OKUL MÜDÜRÜ', 'OKUL MUDURU',
            'MÜDÜR YARDIMCISI', 'MUDUR YARDIMCISI',
            'TASDİK', 'TASDIK',
            'SAYFA :'
        ];

        if (invalidPhrases.some(phrase => normName.includes(phrase))) return true;

        // 4. İki nokta üst üste içeren şüpheli etiket satırları
        if (name.includes(':') && (normName.includes('SAYI') || normName.includes('TOPLAM') || normName.includes('ÖĞRENCİ') || normName.includes('OGRENCI') || normName.includes('KIZ') || normName.includes('ERKEK'))) {
            return true;
        }

        // 5. Tam veya başlık eşitlikleri
        if (normName === 'TOPLAM' || normName === 'GENEL TOPLAM' || normName.startsWith('TOPLAM ') || normName.startsWith('TOPLAM:')) {
            return true;
        }

        return false;
    },

    getStudents: function () {
        const data = this._getData();
        const students = data.students;
        if (!students) return [];
        const arr = Array.isArray(students) ? students : Object.values(students);

        // Otomatik temizleme: Veritabanında kalmış özet/altbilgi satırlarını (örn. "Erkek Öğrenci Sayısı :") temizle
        let hasInvalid = false;
        const validStudents = arr.filter(s => {
            if (this.isInvalidStudentRecord(s)) {
                hasInvalid = true;
                return false;
            }
            return true;
        });

        if (hasInvalid) {
            data.students = validStudents;
            this._saveData(data);
            return validStudents;
        }

        return arr;
    },

    getStudentGenderNormalized: function (student) {
        if (!student) return '';
        let val = student.cinsiyet || student.Cinsiyet || student['Cinsiyeti'] || student['CİNSİYETİ'] || student.gender || student.Gender || student.cns || student.extra1 || '';
        let str = String(val).trim();
        if (!str) return '';
        let norm = str.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase();
        if (norm === 'K' || norm.startsWith('KIZ') || norm.startsWith('KADIN') || norm.startsWith('BAYAN') || norm.startsWith('FEMALE') || norm.includes('(K') || norm.includes('KIZ')) {
            return 'Kız';
        }
        if (norm === 'E' || norm.startsWith('ERKEK') || norm.startsWith('BAY') || norm.startsWith('MALE') || norm.includes('(E') || norm.includes('ERKEK')) {
            return 'Erkek';
        }
        return str;
    },

    addStudent: function (studentObj) {
        if (this.isInvalidStudentRecord(studentObj)) {
            console.warn("Geçersiz öğrenci kaydı engellendi:", studentObj);
            return null;
        }

        // 1. Öğrencinin sorumlu olduğu dersler tanımlı değilse sınıf/alan derslerini otomatik bağla
        if (!Array.isArray(studentObj.dersler) || studentObj.dersler.length === 0) {
            studentObj.dersler = this.resolveStudentDefaultSubjects(studentObj.class, studentObj.alan);
        }

        const data = this._getData();
        // Check if exists using robust string comparison
        const exists = data.students.findIndex(s => String(s.no).trim() === String(studentObj.no).trim());
        if (exists !== -1) {
            data.students[exists] = { ...data.students[exists], ...studentObj }; // Merge update
        } else {
            data.students.push(studentObj);
        }
        this._saveData(data);

        // 2. Henüz yapılmamış (bugün ve gelecekteki) sınav oturumlarındaki uygun boş yerlere otomatik yerleştir
        const assignResult = this.autoAssignStudentToUpcomingSessions(studentObj);
        
        // Nöbet planını geleceğe yönelik otomatik güncelle
        if (typeof window.autoUpdateStudentDuties === 'function') {
            try { window.autoUpdateStudentDuties(true); } catch (e) { console.warn(e); }
        }

        return {
            student: studentObj,
            assignedSessionsCount: assignResult.modifiedCount,
            placedDetails: assignResult.placedDetails
        };
    },

    /**
     * Tek bir öğrenciyi siler ve istenirse bugünden itibaren gelecekteki tüm sınav dağıtımlarındaki koltuklarını boşaltır.
     * @param {string|number} studentNo Öğrenci numarası
     * @param {boolean} removeFromUpcoming Gelecek sınav dağıtımlarından çıkarılsın mı? (Varsayılan: true)
     * @returns {{ removedStudent: Object|null, distributionStats: { modifiedSessionsCount: number, removedSeatsCount: number } }}
     */
    removeStudent: function (studentNo, removeFromUpcoming = true) {
        const data = this._getData();
        const targetNo = String(studentNo ?? '').trim();
        if (!targetNo) return null;

        const idx = (data.students || []).findIndex(s => String(s.no ?? '').trim() === targetNo);
        let removedStd = null;
        if (idx !== -1) {
            removedStd = data.students.splice(idx, 1)[0];
            this._saveData(data);
        }

        let distributionStats = { modifiedSessionsCount: 0, removedSeatsCount: 0 };
        if (removeFromUpcoming) {
            distributionStats = this.removeStudentFromUpcomingSessions(targetNo);
        }

        // Nöbet planını geleceğe yönelik otomatik güncelle
        if (typeof window.autoUpdateStudentDuties === 'function') {
            try { window.autoUpdateStudentDuties(true); } catch (e) { console.warn(e); }
        }

        return { removedStudent: removedStd, distributionStats };
    },

    /**
     * Verilen öğrenci(leri) bugünkü ve gelecekteki tüm sınav dağıtımlarından çıkarır.
     * Geçmiş tarihli sınav dağıtımlarına dokunulmaz.
     * Diğer öğrencilerin dağıtım düzeni ve koltukları aynen korunur.
     * @param {string|number|Array<string|number>} studentNos Çıkarılacak öğrenci no veya listesi
     * @param {Date|string} referenceDate Referans tarih (Varsayılan: bugün)
     * @returns {{ modifiedSessionsCount: number, removedSeatsCount: number }}
     */
    removeStudentFromUpcomingSessions: function (studentNos, referenceDate = new Date()) {
        if (!studentNos) return { modifiedSessionsCount: 0, removedSeatsCount: 0 };
        const rawList = Array.isArray(studentNos) ? studentNos : [studentNos];
        const targetNos = new Set(
            rawList.map(n => String(n ?? '').trim()).filter(n => n.length > 0)
        );
        if (targetNos.size === 0) return { modifiedSessionsCount: 0, removedSeatsCount: 0 };

        const cutoff = new Date(referenceDate);
        cutoff.setHours(0, 0, 0, 0);

        const data = this._getData();
        if (!data.examSessions) return { modifiedSessionsCount: 0, removedSeatsCount: 0 };

        const isArray = Array.isArray(data.examSessions);
        const sessionsList = isArray ? data.examSessions : Object.values(data.examSessions);

        let modifiedSessionsCount = 0;
        let removedSeatsCount = 0;

        sessionsList.forEach(session => {
            if (!session) return;

            // Tarih kontrolü: Tarih belirtilmemişse veya geçersizse aktif dağıtım sayılır.
            // Tarih varsa, referans gününden (bugünden) önce mi kontrol edilir.
            let isUpcomingOrToday = true;
            if (session.date) {
                const sDate = this.parseSessionDateTime(session.date, '00:00');
                if (sDate.getTime() !== 0) {
                    const sMidnight = new Date(sDate.getFullYear(), sDate.getMonth(), sDate.getDate(), 0, 0, 0);
                    isUpcomingOrToday = (sMidnight.getTime() >= cutoff.getTime());
                }
            }

            // Geçmiş tarihteki sınav dağıtımlarına dokunma (arşiv/tarihçe bütünlüğü)
            if (!isUpcomingOrToday) return;

            let sessionChanged = false;

            // 1. Dağıtılmış koltuklardan çıkar (koltuğu boşalt)
            const resultsRooms = Array.isArray(session.results) ? session.results : Object.values(session.results || {});
            resultsRooms.forEach(room => {
                if (!room || !room.seats) return;
                Object.entries(room.seats).forEach(([seatId, seat]) => {
                    const std = seat.student || seat;
                    const no = String(std?.no ?? std?.ogrNo ?? std?.studentNo ?? '').trim();
                    if (targetNos.has(no)) {
                        delete room.seats[seatId];
                        sessionChanged = true;
                        removedSeatsCount++;
                    }
                });
            });

            // 2. excludedStudents listesine ekle (yeniden hesaplamada veya filtrede hariç kalsın)
            if (!Array.isArray(session.excludedStudents)) {
                session.excludedStudents = [];
            }
            targetNos.forEach(no => {
                if (!session.excludedStudents.includes(no)) {
                    session.excludedStudents.push(no);
                    sessionChanged = true;
                }
            });

            // 3. studentStatuses içinden temizle
            if (session.studentStatuses) {
                targetNos.forEach(no => {
                    if (session.studentStatuses[no] !== undefined) {
                        delete session.studentStatuses[no];
                        sessionChanged = true;
                    }
                });
            }

            if (sessionChanged) {
                modifiedSessionsCount++;
            }
        });

        if (modifiedSessionsCount > 0) {
            this._saveData(data);

            // Bellekteki aktif oturum referanslarını güncelle
            if (window.currentRenderedSession && window.currentRenderedSession.id) {
                const updatedCurrent = (Array.isArray(data.examSessions) ? data.examSessions : Object.values(data.examSessions))
                    .find(s => s && s.id === window.currentRenderedSession.id);
                if (updatedCurrent) {
                    window.currentRenderedSession = updatedCurrent;
                    window._currentExamResults = updatedCurrent.results;
                }
            }

            // Oturum listesi UI'ını yenile
            if (typeof window.renderExamSessionsList === 'function') {
                try { window.renderExamSessionsList(); } catch (e) { console.warn(e); }
            }
        }

        return { modifiedSessionsCount, removedSeatsCount };
    },

    /**
     * Verilen sınıf ve alan için okulda mevcut akran öğrencilerinden veya okul ayarlarından varsayılan ders listesini çıkarır.
     * @param {string} className Sınıf adı (örn: "10-A")
     * @param {string} [alanName] Alan/dal adı (örn: "Sayısal", "Eşit Ağırlık")
     * @returns {string[]} Ders isimleri listesi
     */
    resolveStudentDefaultSubjects: function (className, alanName) {
        if (!className) return [];
        const data = this._getData();
        const students = data.students || [];
        const normCls = String(className).trim().toLocaleUpperCase('tr-TR');
        const normAlan = String(alanName || '').trim().toLocaleUpperCase('tr-TR');

        // 1. Aynı sınıf ve aynı alandaki bir öğrencinin dersleri
        if (normAlan) {
            const peerWithAlan = students.find(s => {
                const sc = String(s.class || '').trim().toLocaleUpperCase('tr-TR');
                const sa = String(s.alan || '').trim().toLocaleUpperCase('tr-TR');
                return sc === normCls && sa === normAlan && Array.isArray(s.dersler) && s.dersler.length > 0;
            });
            if (peerWithAlan && peerWithAlan.dersler && peerWithAlan.dersler.length > 0) {
                return [...peerWithAlan.dersler];
            }
        }

        // 2. Aynı sınıftaki herhangi bir öğrencinin dersleri
        const peerInClass = students.find(s => {
            const sc = String(s.class || '').trim().toLocaleUpperCase('tr-TR');
            return sc === normCls && Array.isArray(s.dersler) && s.dersler.length > 0;
        });
        if (peerInClass && peerInClass.dersler && peerInClass.dersler.length > 0) {
            return [...peerInClass.dersler];
        }

        // 3. Aynı sınıf kademesinde (örn. 11. sınıflar) aynı alandaki bir öğrencinin dersleri
        const gradeMatch = normCls.match(/\b(\d+)/);
        const grade = gradeMatch ? gradeMatch[1] : '';
        if (grade && normAlan) {
            const gradePeerWithAlan = students.find(s => {
                const sc = String(s.class || '').trim().toLocaleUpperCase('tr-TR');
                const sa = String(s.alan || '').trim().toLocaleUpperCase('tr-TR');
                const gm = sc.match(/\b(\d+)/);
                return gm && gm[1] === grade && sa === normAlan && Array.isArray(s.dersler) && s.dersler.length > 0;
            });
            if (gradePeerWithAlan && gradePeerWithAlan.dersler && gradePeerWithAlan.dersler.length > 0) {
                return [...gradePeerWithAlan.dersler];
            }
        }

        // 4. Aynı sınıf kademesindeki herhangi bir öğrencinin dersleri
        if (grade) {
            const anyGradePeer = students.find(s => {
                const sc = String(s.class || '').trim().toLocaleUpperCase('tr-TR');
                const gm = sc.match(/\b(\d+)/);
                return gm && gm[1] === grade && Array.isArray(s.dersler) && s.dersler.length > 0;
            });
            if (anyGradePeer && anyGradePeer.dersler && anyGradePeer.dersler.length > 0) {
                return [...anyGradePeer.dersler];
            }
        }

        // 5. Okul ayarlarında tanımlı dersler (kademe eki eklenerek)
        const schoolSettings = this.getSchoolSettings();
        if (schoolSettings && Array.isArray(schoolSettings.subjects) && schoolSettings.subjects.length > 0) {
            return schoolSettings.subjects.map(sub => grade ? `${sub.trim()} ${grade}` : sub.trim());
        }

        return [];
    },

    /**
     * Yeni veya güncellenen bir öğrenciyi, referans tarihten sonraki (henüz yapılmamış)
     * ve sınıfının dahil olduğu sınav oturumlarındaki uygun boş koltuklara otomatik yerleştirir.
     * Mevcut dağıtım kesinlikle bozulmaz, diğer öğrencilerin yerleri aynen korunur.
     * @param {Object} studentObj Öğrenci objesi
     * @param {Date|string} [referenceDate] Referans tarih (Varsayılan: bugün)
     * @returns {{ modifiedCount: number, placedDetails: Array<{sessionId: string, sessionName: string, sessionDate: string, roomName: string, seatId: string, subject: string}> }}
     */
    autoAssignStudentToUpcomingSessions: function (studentObj, referenceDate = new Date()) {
        if (!studentObj || !studentObj.no || !studentObj.class) {
            return { modifiedCount: 0, placedDetails: [] };
        }

        const data = this._getData();
        if (!data.examSessions) return { modifiedCount: 0, placedDetails: [] };

        const targetNo = String(studentObj.no).trim();
        const targetCls = String(studentObj.class || '').trim().toLocaleUpperCase('tr-TR');
        const targetAlan = String(studentObj.alan || '').trim().toLocaleUpperCase('tr-TR');

        // Öğrencinin dersleri boşsa otomatik sınıf/alan derslerini bağla
        if (!Array.isArray(studentObj.dersler) || studentObj.dersler.length === 0) {
            studentObj.dersler = this.resolveStudentDefaultSubjects(studentObj.class, studentObj.alan);
        }

        const cutoff = new Date(referenceDate);
        cutoff.setHours(0, 0, 0, 0);

        const sessionsList = Array.isArray(data.examSessions) ? data.examSessions : Object.values(data.examSessions);
        let modifiedCount = 0;
        const placedDetails = [];

        sessionsList.forEach(session => {
            if (!session || !session.results || !Array.isArray(session.results) || session.results.length === 0) {
                return;
            }

            // 1. Tarih kontrolü: Henüz yapılmamış (bugün veya gelecekteki) oturumlar
            let isUpcomingOrToday = true;
            if (session.date) {
                const sDate = this.parseSessionDateTime(session.date, '00:00');
                if (sDate.getTime() !== 0) {
                    const sMidnight = new Date(sDate.getFullYear(), sDate.getMonth(), sDate.getDate(), 0, 0, 0);
                    isUpcomingOrToday = (sMidnight.getTime() >= cutoff.getTime());
                }
            }
            if (!isUpcomingOrToday) return;

            // 2. Öğrenci zaten bu oturumda bir koltuğa yerleştirilmiş mi?
            let alreadySeated = false;
            session.results.forEach(r => {
                if (r && r.seats) {
                    Object.values(r.seats).forEach(seat => {
                        const std = seat.student || seat;
                        if (std && String(std.no ?? '').trim() === targetNo) {
                            alreadySeated = true;
                        }
                    });
                }
            });
            if (alreadySeated) return;

            // 3. Bu oturum öğrencinin sınıfını kapsıyor mu?
            let classInSession = false;
            if (Array.isArray(session.selectedClasses)) {
                classInSession = session.selectedClasses.some(c => {
                    const cNorm = String(c || '').trim().toLocaleUpperCase('tr-TR');
                    return cNorm === targetCls ||
                           cNorm.includes('_' + targetCls + '_') ||
                           cNorm.startsWith(targetCls + '|') ||
                           cNorm === targetCls + '|' + (targetAlan || 'GENEL');
                });
            }

            // Oturumda oturan akran öğrenci var mı kontrolü
            if (!classInSession && session.results) {
                session.results.forEach(r => {
                    if (classInSession || !r.seats) return;
                    Object.values(r.seats).forEach(seat => {
                        const std = seat.student || seat;
                        if (std && String(std.class || '').trim().toLocaleUpperCase('tr-TR') === targetCls) {
                            classInSession = true;
                        }
                    });
                });
            }

            if (!classInSession) return; // Oturum bu sınıfı içermiyor

            // 4. Öğrencinin oturumdaki sınav dersini (_matchedSubject) tespit et
            let matchedSubject = null;

            // 4a. Aynı sınıf ve aynı alandaki akran öğrencinin dersini bul
            session.results.forEach(r => {
                if (matchedSubject || !r.seats) return;
                Object.values(r.seats).forEach(seat => {
                    if (matchedSubject) return;
                    const std = seat.student || seat;
                    if (!std) return;
                    const sCls = String(std.class || '').trim().toLocaleUpperCase('tr-TR');
                    const sAlan = String(std.alan || '').trim().toLocaleUpperCase('tr-TR');
                    if (sCls === targetCls && (!targetAlan || sAlan === targetAlan)) {
                        matchedSubject = std._matchedSubject || std.subject;
                    }
                });
            });

            // 4b. Aynı sınıftaki herhangi bir akranın dersini bul
            if (!matchedSubject) {
                session.results.forEach(r => {
                    if (matchedSubject || !r.seats) return;
                    Object.values(r.seats).forEach(seat => {
                        if (matchedSubject) return;
                        const std = seat.student || seat;
                        if (std && String(std.class || '').trim().toLocaleUpperCase('tr-TR') === targetCls) {
                            matchedSubject = std._matchedSubject || std.subject;
                        }
                    });
                });
            }

            // 4c. Öğrencinin sorumlu olduğu dersler ile oturum derslerini eşleştir
            if (!matchedSubject && studentObj.dersler && studentObj.dersler.length > 0) {
                const sesSubs = [];
                (session.subjects || []).forEach(sub => {
                    const sn = typeof sub === 'object' ? sub.name : sub;
                    if (sn) sesSubs.push(sn);
                });
                const norm = str => String(str || '').trim().toLocaleUpperCase('tr-TR').replace(/I/g, 'İ');
                for (const d of studentObj.dersler) {
                    const dn = norm(d);
                    const found = sesSubs.find(s => {
                        const sn = norm(s);
                        return dn === sn || dn.startsWith(sn + ' ') || sn.startsWith(dn + ' ');
                    });
                    if (found) {
                        matchedSubject = found;
                        break;
                    }
                }
            }

            // 4d. Oturumda tek ders varsa varsayılan al
            if (!matchedSubject) {
                if (session.subject) matchedSubject = session.subject;
                else if (Array.isArray(session.subjects) && session.subjects.length === 1) {
                    matchedSubject = typeof session.subjects[0] === 'object' ? session.subjects[0].name : session.subjects[0];
                }
            }

            if (!matchedSubject) return; // Uygun sınav dersi bulunamadı

            // 5. Oturumdaki tüm salonlardan uygun boş koltukları topla
            const candidateSeats = [];
            session.results.forEach((room, rIdx) => {
                for (let g = 1; g <= (room.groups || 1); g++) {
                    const conf = room.groupConfigs ? room.groupConfigs[g - 1] : { rows: room.rows || 1, cols: room.cols || 1 };
                    for (let row = 1; row <= (conf.rows || 1); row++) {
                        for (let col = 1; col <= (conf.cols || 1); col++) {
                            const sid = `G${g}-S${row}-C${col}`;
                            if (room.disabledSeats && room.disabledSeats.includes(sid)) continue;
                            if (room.seats && room.seats[sid]) continue; // Koltuk dolu

                            // Çakışma puanı hesapla: Komşularda aynı sınıf veya aynı ders varsa puan artar
                            let clashScore = 0;
                            const neighbors = [
                                `G${g}-S${row - 1}-C${col}`,
                                `G${g}-S${row + 1}-C${col}`,
                                `G${g}-S${row}-C${col - 1}`,
                                `G${g}-S${row}-C${col + 1}`
                            ];
                            neighbors.forEach(nSid => {
                                const nSeat = room.seats ? room.seats[nSid] : null;
                                if (nSeat) {
                                    const nStd = nSeat.student || nSeat;
                                    if (nStd) {
                                        if (String(nStd.class || '').trim().toLocaleUpperCase('tr-TR') === targetCls) {
                                            clashScore += 10;
                                        }
                                        if (nStd._matchedSubject && nStd._matchedSubject === matchedSubject) {
                                            clashScore += 5;
                                        }
                                    }
                                }
                            });

                            candidateSeats.push({
                                roomIdx: rIdx,
                                room: room,
                                seatId: sid,
                                row: row,
                                col: col,
                                clashScore: clashScore
                            });
                        }
                    }
                }
            });

            if (candidateSeats.length === 0) {
                console.warn(`[autoAssignStudentToUpcomingSessions] "${session.name || session.id}" oturumunda boş koltuk bulunamadı.`);
                return;
            }

            // En uygun (en az çakışmalı) koltuğu seç
            candidateSeats.sort((a, b) => a.clashScore - b.clashScore);
            const bestSeat = candidateSeats[0];

            let groupLabel = 'A';
            if (session.hasGroups) {
                const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
                groupLabel = alphabet[(bestSeat.col - 1) % (session.groupCount || 2)] || 'A';
            }

            if (!bestSeat.room.seats) bestSeat.room.seats = {};
            const studentEntry = {
                no: studentObj.no,
                name: studentObj.name,
                class: studentObj.class,
                alan: studentObj.alan || '',
                _matchedSubject: matchedSubject,
                _groupLabel: groupLabel,
                dersler: studentObj.dersler || [matchedSubject],
                status: 'Aktif'
            };
            if (studentObj.ogrenciKodu) studentEntry.ogrenciKodu = studentObj.ogrenciKodu;
            bestSeat.room.seats[bestSeat.seatId] = studentEntry;

            // Oturum sınıf/hariç listesini güncelle
            if (!Array.isArray(session.selectedClasses)) session.selectedClasses = [];
            if (!session.selectedClasses.includes(studentObj.class)) {
                session.selectedClasses.push(studentObj.class);
            }
            if (Array.isArray(session.excludedStudents)) {
                session.excludedStudents = session.excludedStudents.filter(no => String(no).trim() !== targetNo);
            }

            // Gerekirse oturum ders listesinde görünmesini sağla
            if (Array.isArray(session.subjects)) {
                const existsInSesSubs = session.subjects.some(s => {
                    const sn = typeof s === 'object' ? s.name : s;
                    return sn === matchedSubject;
                });
                if (!existsInSesSubs) {
                    session.subjects.push({ name: matchedSubject, hasGroups: session.hasGroups || false });
                }
            }

            modifiedCount++;
            placedDetails.push({
                sessionId: session.id,
                sessionName: session.name || session.id,
                sessionDate: session.date || '',
                sessionTime: session.time || '',
                roomName: bestSeat.room.name,
                seatId: bestSeat.seatId,
                subject: matchedSubject
            });
        });

        if (modifiedCount > 0) {
            this._saveData(data);
            if (typeof window.renderExamSessionsList === 'function') {
                try { window.renderExamSessionsList(); } catch (e) { console.warn(e); }
            }
        }

        return { modifiedCount, placedDetails };
    },

    bulkImportStudents: function (studentList, mode) {
        const data = this._getData();
        // Geçersiz veya özet satırlarını filtrele
        studentList = (studentList || []).filter(s => !this.isInvalidStudentRecord(s));

        const stats = {
            totalStudents: 0,
            totalClasses: 0,
            addedCount: 0,
            deletedCount: 0,
            classChangedCount: 0
        };

        // Helper for student identification (Number + Name) - Robust against Turkish casing
        const normalizeName = (n) => (n || '').trim().replace(/i/g, 'İ').toUpperCase();
        const getId = s => `${String(s.no).trim()}|${normalizeName(s.name)}`;

        if (mode === 'fresh') {
            const classesSet = new Set();
            studentList.forEach(s => classesSet.add(s.class));
            stats.totalStudents = studentList.length;
            stats.totalClasses = classesSet.size;
            data.students = studentList;
        } else {
            // mode === 'update' (Sync operation - Class aware)
            const existingStudents = data.students || [];
            const existingMap = new Map();
            existingStudents.forEach(s => existingMap.set(getId(s), s));

            const newStudentsMap = new Map();
            studentList.forEach(s => newStudentsMap.set(getId(s), s));
            
            // Classes present in the new Excel list
            const classesInExcel = new Set();
            studentList.forEach(s => classesInExcel.add(s.class));

            const finalStudents = [];
            const deletedStudentNos = [];
            const newAddedStudents = [];

            // 1. Process new students and updates from Excel
            studentList.forEach(newStd => {
                const id = getId(newStd);
                if (existingMap.has(id)) {
                    // Existing student - check for class change or other updates
                    const existingStd = existingMap.get(id);
                    if (existingStd.class !== newStd.class) {
                        stats.classChangedCount++;
                    }
                    // Merge data, keeping existing student's extra data but updating Excel fields
                    let merged = { ...existingStd, ...newStd };
                    if (!newStd.extra1 && existingStd.extra1) merged.extra1 = existingStd.extra1;
                    if (!newStd.cinsiyet && existingStd.cinsiyet) merged.cinsiyet = existingStd.cinsiyet;
                    if (!newStd.gender && existingStd.gender) merged.gender = existingStd.gender;
                    finalStudents.push(merged);
                } else {
                    // New student
                    stats.addedCount++;
                    if (!Array.isArray(newStd.dersler) || newStd.dersler.length === 0) {
                        newStd.dersler = this.resolveStudentDefaultSubjects(newStd.class, newStd.alan);
                    }
                    finalStudents.push(newStd);
                    newAddedStudents.push(newStd);
                }
            });

            // 2. Decide what to do with existing students NOT in the Excel file
            existingStudents.forEach(oldStd => {
                const id = getId(oldStd);
                if (!newStudentsMap.has(id)) {
                    // This student is NOT in the new list.
                    // If their class IS in the Excel file, it means they are intentional deletions for that class.
                    // If their class IS NOT in the Excel file, we KEEP them (Partial update support).
                    if (classesInExcel.has(oldStd.class)) {
                        stats.deletedCount++;
                        deletedStudentNos.push(oldStd.no);
                    } else {
                        finalStudents.push(oldStd);
                    }
                }
            });

            data.students = finalStudents;

            if (deletedStudentNos.length > 0) {
                this.removeStudentFromUpcomingSessions(deletedStudentNos);
            }

            if (newAddedStudents.length > 0) {
                let autoPlacedCount = 0;
                newAddedStudents.forEach(st => {
                    const res = this.autoAssignStudentToUpcomingSessions(st);
                    if (res && res.modifiedCount > 0) autoPlacedCount += res.modifiedCount;
                });
                stats.autoPlacedCount = autoPlacedCount;
            }
        }

        this._saveData(data);
        
        // Nöbet planını geleceğe yönelik otomatik güncelle
        if (typeof window.autoUpdateStudentDuties === 'function') {
            window.autoUpdateStudentDuties(true);
        }
        
        return stats;
    },

    resetAllStudentRuleAcceptances: function () {
        const data = this._getData();
        if (!data.school) data.school = {};
        data.school.rulesResetAt = Date.now();

        let count = 0;
        if (data.students) {
            data.students.forEach(s => {
                if (s.rulesAcceptedAt) {
                    s.rulesAcceptedAt = 0; // Reset
                    count++;
                }
            });
        }
        this._saveData(data);
        return count > 0 ? count : 1;
    },

    // --- Classrooms API ---
    getClassrooms: function () {
        const rooms = this._getData().classrooms;
        if (!rooms) return [];
        const arr = Array.isArray(rooms) ? rooms : Object.values(rooms);
        arr.forEach(r => {
            if (r && !r.teacherDeskPos) r.teacherDeskPos = 'right';
        });
        return arr;
    },

    addClassroom: function (roomObj) {
        if (roomObj && !roomObj.teacherDeskPos) {
            roomObj.teacherDeskPos = 'right';
        }
        const data = this._getData();
        const exists = data.classrooms.findIndex(r => r.name === roomObj.name);
        if (exists !== -1) {
            data.classrooms[exists] = roomObj;
        } else {
            data.classrooms.push(roomObj);
        }
        this._saveData(data);
    },

    removeClassroom: function (name) {
        const data = this._getData();
        data.classrooms = data.classrooms.filter(r => r.name !== name);
        this._saveData(data);
    },

    // --- Exam Sessions API ---
    getExamSessions: function () {
        const data = this._getData();
        const sessions = data.examSessions;
        if (!sessions) return [];
        const arr = Array.isArray(sessions) ? sessions : Object.values(sessions);

        const classrooms = (data.classrooms && Array.isArray(data.classrooms)) ? data.classrooms : Object.values(data.classrooms || {});
        const normRoom = (s) => String(s || '').trim().toLocaleUpperCase('tr-TR').replace(/[^0-9A-ZÇĞİÖŞÜ]/g, '');
        const classroomMap = new Map();
        classrooms.forEach(c => {
            if (c && c.name) classroomMap.set(normRoom(c.name), c.teacherDeskPos || 'right');
        });

        // Otomatik temizleme: Dağıtımı yapılmış oturumlarda koltukta bulunmayan eski öğrenci statülerini temizle
        let mutated = false;
        arr.forEach(ses => {
            if (ses && Array.isArray(ses.results)) {
                ses.results.forEach(r => {
                    if (r) {
                        if (!r.seats) r.seats = {};
                        const mappedDesk = classroomMap.get(normRoom(r.name));
                        if (mappedDesk) {
                            r.teacherDeskPos = mappedDesk;
                        } else if (!r.teacherDeskPos) {
                            r.teacherDeskPos = 'right';
                        }
                    }
                });
            }
            // Otomatik temizleme: Dağıtımı yapılmış oturumlarda koltuklarda hiçbir öğrencinin almadığı dersleri ses.subjects'ten temizle
            if (ses && Array.isArray(ses.results) && ses.results.length > 0 && Array.isArray(ses.subjects) && ses.subjects.length > 0) {
                const activeSubjectNames = new Set();
                const activeGrades = new Set();
                let hasAnySeat = false;
                ses.results.forEach(r => {
                    if (r && r.seats) {
                        Object.values(r.seats).forEach(seat => {
                            const std = seat.student || seat;
                            if (std) {
                                hasAnySeat = true;
                                const sub = std._matchedSubject || std.subject;
                                if (sub && typeof sub === 'string' && sub.trim()) {
                                    activeSubjectNames.add(sub.trim());
                                }
                                const cls = std.class || std.sinif || '';
                                const gm = String(cls).match(/\b(\d+)/);
                                if (gm) activeGrades.add(gm[1]);
                            }
                        });
                    }
                });

                if (hasAnySeat && activeSubjectNames.size > 0) {
                    const filtered = ses.subjects.filter(s => {
                        const sName = typeof s === 'object' ? s.name : s;
                        if (!sName || typeof sName !== 'string') return false;
                        const trimmed = sName.trim();
                        // 1. Doğrudan veya parçalı eşleşme
                        const matchesActiveSub = Array.from(activeSubjectNames).some(act => 
                            act === trimmed || act.startsWith(trimmed + " ") || trimmed.startsWith(act + " ")
                        );
                        if (!matchesActiveSub) return false;
                        // 2. Eğer ders adında belirli bir sınıf derecesi geçiyorsa (örn. Fizik 12), bu derecenin aktif koltuklarda olup olmadığını kontrol et
                        const gradeMatch = trimmed.match(/\b(\d+)\b/);
                        if (gradeMatch && activeGrades.size > 0 && !activeGrades.has(gradeMatch[1])) {
                            return false;
                        }
                        return true;
                    });
                    if (filtered.length > 0 && filtered.length !== ses.subjects.length) {
                        ses.subjects = filtered;
                        mutated = true;
                    }
                }
            }

            if (ses && Array.isArray(ses.results) && ses.results.length > 0 && ses.studentStatuses) {
                const seatStudentNos = new Set();
                ses.results.forEach(r => {
                    if (r && r.seats) {
                        Object.values(r.seats).forEach(seat => {
                            const std = seat.student || seat;
                            const no = std?.no ?? std?.ogrNo ?? std?.studentNo;
                            if (no !== undefined && no !== null && String(no).trim() !== '') {
                                seatStudentNos.add(String(no).trim());
                            }
                        });
                    }
                });
                if (seatStudentNos.size > 0) {
                    const keys = Object.keys(ses.studentStatuses);
                    let hadExtra = false;
                    keys.forEach(k => {
                        if (!seatStudentNos.has(String(k).trim())) {
                            delete ses.studentStatuses[k];
                            hadExtra = true;
                        }
                    });
                    if (hadExtra) mutated = true;
                }
            }
        });
        if (mutated && this._memoryData) {
            this._memoryData.examSessions = arr;
            try {
                localStorage.setItem(this._getStorageKey(), JSON.stringify(this._memoryData));
            } catch (e) {}
        }

        return arr;
    },

    addExamSession: function (sessionObj) {
        const data = this._getData();
        if (!data.examSessions) data.examSessions = [];

        if (sessionObj && Array.isArray(sessionObj.results)) {
            sessionObj.results.forEach(r => {
                if (r && !r.seats) r.seats = {};
            });
        }

        // Apply default messages if empty
        if (!sessionObj.studentMsg) {
            sessionObj.studentMsg = "Lütfen sınav kurallarına uyunuz. Görevli Öğretmen sizi uyarmak zorunda değildir.";
        }
        if (!sessionObj.teacherMsg) {
            sessionObj.teacherMsg = "Gelmeyen öğrencinin açıklama hanesine GİRMEDİ yazınız. Kolaylıklar dilerim";
        }
        if (sessionObj.date) {
            sessionObj.date = this.formatDateToStandard(sessionObj.date);
        }
        if (typeof sessionObj.isPublished === 'undefined') {
            sessionObj.isPublished = false;
        }

        // Dağıtımda (results) yer alan güncel öğrenci numaralarını ve koltuktaki durumları topla
        const currentSeatStudents = new Map();
        if (sessionObj.results && Array.isArray(sessionObj.results)) {
            sessionObj.results.forEach(r => {
                if (r && r.seats) {
                    Object.values(r.seats).forEach(seat => {
                        const std = seat.student || seat;
                        const no = std?.no ?? std?.ogrNo ?? std?.studentNo;
                        if (no !== undefined && no !== null && String(no).trim() !== '') {
                            const sno = String(no).trim();
                            currentSeatStudents.set(sno, std.status || seat.status || 'Aktif');
                        }
                    });
                }
            });
        }

        const exists = data.examSessions.findIndex(s => s.id === sessionObj.id);
        if (exists !== -1) {
            const existingSes = data.examSessions[exists];
            // If studentStatuses is explicitly provided on sessionObj, respect it; otherwise merge from existing
            const prevStatuses = sessionObj.studentStatuses ? Object.assign({}, sessionObj.studentStatuses) : Object.assign({}, existingSes.studentStatuses || {});
            const mergedStatuses = {};

            if (currentSeatStudents.size > 0) {
                // Sadece güncel dağıtımda olan öğrencilerin statülerini koru / ekle
                currentSeatStudents.forEach((defStatus, sno) => {
                    mergedStatuses[sno] = prevStatuses[sno] || defStatus || 'Aktif';
                });
            } else {
                Object.assign(mergedStatuses, prevStatuses);
            }

            sessionObj.studentStatuses = mergedStatuses;

            // Statüleri doğrudan dağıtımdaki (results) koltuklara işle -> Dağıtımla birlikte saklansın
            if (sessionObj.results && Array.isArray(sessionObj.results)) {
                sessionObj.results.forEach(r => {
                    if (r.seats) {
                        Object.values(r.seats).forEach(seat => {
                            const std = seat.student || seat;
                            const no = std?.no ?? std?.ogrNo ?? std?.studentNo;
                            if (no !== undefined && no !== null) {
                                const sno = String(no).trim();
                                const st = sessionObj.studentStatuses[sno];
                                if (st && st !== 'Aktif' && st !== 'GELDİ') {
                                    if (std) std.status = st;
                                    seat.status = st;
                                    if (seat.student) seat.student.status = st;
                                } else {
                                    if (std) delete std.status;
                                    delete seat.status;
                                    if (seat.student) delete seat.student.status;
                                }
                            }
                        });
                    }
                });
            }

            data.examSessions[exists] = sessionObj;
        } else {
            if (!sessionObj.studentStatuses) sessionObj.studentStatuses = {};
            if (currentSeatStudents.size > 0) {
                const freshStatuses = {};
                currentSeatStudents.forEach((defStatus, sno) => {
                    freshStatuses[sno] = sessionObj.studentStatuses[sno] || defStatus || 'Aktif';
                });
                sessionObj.studentStatuses = freshStatuses;
            }
            if (sessionObj.results && Array.isArray(sessionObj.results)) {
                sessionObj.results.forEach(r => {
                    if (r.seats) {
                        Object.values(r.seats).forEach(seat => {
                            const std = seat.student || seat;
                            const no = std?.no ?? std?.ogrNo ?? std?.studentNo;
                            if (no !== undefined && no !== null) {
                                const sno = String(no).trim();
                                const st = sessionObj.studentStatuses[sno];
                                if (st) {
                                    if (std) std.status = st;
                                    seat.status = st;
                                    if (seat.student) seat.student.status = st;
                                }
                            }
                        });
                    }
                });
            }
            data.examSessions.push(sessionObj);
        }
        this._saveData(data);
    },

    removeExamSession: function (id) {
        const data = this._getData();
        if (!data.examSessions) return;
        data.examSessions = data.examSessions.filter(s => s.id !== id);
        this._saveData(data);
    },

    // --- Sorted Exam Sessions for UI ---
    getSortedExamSessions: function () {
        const sessions = this.getExamSessions();
        if (!sessions || sessions.length === 0) return [];

        const nowTime = new Date().getTime();

        return [...sessions].sort((a, b) => {
            const startA = this.parseSessionDateTime(a.date, a.time).getTime();
            const startB = this.parseSessionDateTime(b.date, b.time).getTime();

            const diffA = Math.abs(startA - nowTime);
            const diffB = Math.abs(startB - nowTime);

            return diffA - diffB;
        });
    },

    parseSessionDateTime: function (dateStr, timeStr) {
        if (!dateStr) return new Date(0);
        let ds = String(dateStr).trim();
        if (ds.includes('.')) {
            const parts = ds.split('.');
            if (parts.length === 3) {
                const day = parts[0].trim().padStart(2, '0');
                const month = parts[1].trim().padStart(2, '0');
                const year = parts[2].trim();
                ds = `${year}-${month}-${day}`; // DD.MM.YYYY or D.M.YYYY to YYYY-MM-DD
            }
        } else if (ds.includes('/')) {
            const parts = ds.split('/');
            if (parts.length === 3) {
                const day = parts[0].trim().padStart(2, '0');
                const month = parts[1].trim().padStart(2, '0');
                const year = parts[2].trim();
                ds = `${year}-${month}-${day}`;
            }
        }

        let ts = String(timeStr || "00:00").trim();
        if (ts.includes('. Ders') || ts.includes('.Ders') || ts.toLowerCase().includes('ders')) {
            const lessonNum = parseInt(ts);
            const school = this.getSchoolSettings();
            const lessonTimes = (school && school.lessonTimes) || {};
            const startTime = lessonTimes[`${lessonNum}_start`];
            ts = startTime || "08:00"; // Default to 08:00 if not set
        } else if (ts.includes(':')) {
            const parts = ts.split(':');
            const h = parts[0].trim().padStart(2, '0');
            const m = (parts[1] || '00').trim().padStart(2, '0');
            ts = `${h}:${m}`;
        }

        const d = new Date(`${ds}T${ts}:00`);
        // If invalid date, return epoch
        return isNaN(d.getTime()) ? new Date(0) : d;
    },

    getSessionEndDateTime: function (dateStr, timeStr, forcedDuration) {
        const start = this.parseSessionDateTime(dateStr, timeStr);
        const school = this.getSchoolSettings();
        const defaultDuration = (school.defaultTimes && school.defaultTimes.defaultExamDuration) || 40;
        let duration = forcedDuration || defaultDuration;

        if (!forcedDuration && timeStr && timeStr.includes('. Ders')) {
            const lessonNum = parseInt(timeStr);
            const school = this.getSchoolSettings();
            const lessonTimes = school.lessonTimes || {};
            const endStr = lessonTimes[`${lessonNum}_end`];
            if (endStr) {
                let ds = dateStr;
                if (ds.includes('.')) {
                    const parts = ds.split('.');
                    if (parts.length === 3 && parts[0].length === 2) { ds = `${parts[2]}-${parts[1]}-${parts[0]}`; }
                }
                const d = new Date(`${ds}T${endStr}:00`);
                if (!isNaN(d.getTime())) return d;
            }
        }

        return new Date(start.getTime() + duration * 60000);
    },

    // --- Dashboard Specific Computed Data ---
    getStats: function () {
        const data = this._getData();
        const totalStudents = data.students.length;

        // Find unique classes
        const classesSet = new Set();
        data.students.forEach(s => classesSet.add(s.class));
        const totalClasses = classesSet.size;

        const totalRooms = data.classrooms.length;

        let totalCapacity = 0;
        data.classrooms.forEach(room => {
            let roomSeats = 0;
            if (room.groupConfigs) {
                room.groupConfigs.forEach(conf => roomSeats += (conf.rows * conf.cols));
            } else {
                roomSeats = (room.groups || 1) * (room.rows || 1) * (room.cols || 1);
            }
            const disabledCount = room.disabledSeats ? room.disabledSeats.length : 0;
            totalCapacity += (roomSeats - disabledCount);
        });

        return {
            totalStudents,
            totalClasses,
            totalRooms,
            totalCapacity
        };
    },

    // --- Date Format Helpers & Migration ---
    formatDateToStandard: function (val) {
        if (!val) return "";
        if (val.includes('-')) {
            const parts = val.split('-');
            if (parts.length === 3 && parts[0].length === 4) {
                return `${parts[2]}.${parts[1]}.${parts[0]}`; // YYYY-MM-DD to DD.MM.YYYY
            }
        }
        return val;
    },

    formatDateToInput: function (val) {
        if (!val) return "";
        if (val.includes('.')) {
            const parts = val.split('.');
            if (parts.length === 3 && parts[0].length === 2) {
                return `${parts[2]}-${parts[1]}-${parts[0]}`; // DD.MM.YYYY to YYYY-MM-DD
            }
        }
        return val;
    },

    _migrateDateFormats: function () {
        if (!this._memoryData || !this._memoryData.examSessions) return;
        let changed = false;
        Object.values(this._memoryData.examSessions).forEach(ses => {
            if (ses && ses.date && typeof ses.date === 'string') {
                // If it's YYYY-MM-DD (Standard HTML Date Input)
                if (ses.date.includes('-')) {
                    ses.date = this.formatDateToStandard(ses.date);
                    changed = true;
                }
                // If it's YYYY.MM.DD (Incorrectly saved earlier)
                else if (ses.date.includes('.') && ses.date.split('.')[0].length === 4) {
                    const parts = ses.date.split('.');
                    if (parts.length === 3) {
                        ses.date = `${parts[2]}.${parts[1]}.${parts[0]}`;
                        changed = true;
                    }
                }
            }
        });
        if (changed) {
            console.log("Date formats fixed and standardized to DD.MM.YYYY");
            this._saveData(this._memoryData);
        }
    },

    // --- PDF & File Fetching Utilities ---
    _fileBytesCache: {},
    _activePromises: {},

    validateBuffer: function (buffer) {
        if (!buffer || buffer.byteLength < 16) return false;
        
        const arr = new Uint8Array(buffer.slice(0, 50));
        const str = String.fromCharCode(...arr);
        
        // Kesin PDF imzası (Baştaki 1024 byte içinde %PDF- olmalı)
        const headerStr = String.fromCharCode(...new Uint8Array(buffer.slice(0, 1024)));
        if (headerStr.includes('%PDF-')) return true;

        // TTF: 0x00 0x01 0x00 0x00
        if (arr[0] === 0x00 && arr[1] === 0x01 && arr[2] === 0x00 && arr[3] === 0x00) return true;
        // OTF: 'OTTO'
        if (arr[0] === 0x4F && arr[1] === 0x54 && arr[2] === 0x54 && arr[3] === 0x4F) return true;
        // WOFF: 'wOFF'
        if (arr[0] === 0x77 && arr[1] === 0x4F && arr[2] === 0x46 && arr[3] === 0x46) return true;
        // WOFF2: 'wOF2'
        if (arr[0] === 0x77 && arr[1] === 0x4F && arr[2] === 0x46 && arr[3] === 0x32) return true;

        // JPEG: FF D8 FF
        if (arr[0] === 0xFF && arr[1] === 0xD8 && arr[2] === 0xFF) return true;
        // PNG: 89 50 4E 47
        if (arr[0] === 0x89 && arr[1] === 0x50 && arr[2] === 0x4E && arr[3] === 0x47) return true;
        // GIF: GIF8
        if (arr[0] === 0x47 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x38) return true;
        // WEBP: RIFF .... WEBP
        if (arr[0] === 0x52 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x46 && arr[8] === 0x57 && arr[9] === 0x45 && arr[10] === 0x42 && arr[11] === 0x50) return true;

        // MP3 (ID3v2): ID3
        if (arr[0] === 0x49 && arr[1] === 0x44 && arr[2] === 0x33) return true;
        // MP3 (no ID3 tag): FF FB or FF F3 or FF F2
        if (arr[0] === 0xFF && (arr[1] === 0xFB || arr[1] === 0xF3 || arr[1] === 0xF2)) return true;
        // MP4 / M4A: starts with ftyp at index 4
        if (arr[4] === 0x66 && arr[5] === 0x74 && arr[6] === 0x79 && arr[7] === 0x70) return true;
        // WAV: RIFF at start and WAVE at byte 8
        if (arr[0] === 0x52 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x46 && arr[8] === 0x57 && arr[9] === 0x41 && arr[10] === 0x56 && arr[11] === 0x45) return true;
        // OGG: OggS
        if (arr[0] === 0x4F && arr[1] === 0x67 && arr[2] === 0x67 && arr[3] === 0x53) return true;
        // WEBM / MKV: EBML header (1A 45 DF A3)
        if (arr[0] === 0x1A && arr[1] === 0x45 && arr[2] === 0xDF && arr[3] === 0xA3) return true;

        // Kesin emin olamadıysak reddet.
        const sig = Array.from(arr.slice(0, 8)).map(b => b.toString(16).padStart(2, '0')).join(' ');
        console.warn(`Tampon doğrulanamadı (Boyut: ${buffer.byteLength}). İmza: ${sig} | Metin: ${str.slice(0, 20)}`);
        return false;
    },

    detectMimeType: function (buffer, defaultType = 'application/octet-stream') {
        if (!buffer || buffer.byteLength < 12) return defaultType;
        const arr = new Uint8Array(buffer.slice(0, 50));
        
        // PDF
        const headerStr = String.fromCharCode(...new Uint8Array(buffer.slice(0, 1024)));
        if (headerStr.includes('%PDF-')) return 'application/pdf';
        
        // JPEG
        if (arr[0] === 0xFF && arr[1] === 0xD8 && arr[2] === 0xFF) return 'image/jpeg';
        // PNG
        if (arr[0] === 0x89 && arr[1] === 0x50 && arr[2] === 0x4E && arr[3] === 0x47) return 'image/png';
        // GIF
        if (arr[0] === 0x47 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x38) return 'image/gif';
        // WEBP
        if (arr[0] === 0x52 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x46 && arr[8] === 0x57 && arr[9] === 0x45 && arr[10] === 0x42 && arr[11] === 0x50) return 'image/webp';
        
        // MP3
        if (arr[0] === 0x49 && arr[1] === 0x44 && arr[2] === 0x33) return 'audio/mpeg';
        if (arr[0] === 0xFF && (arr[1] === 0xFB || arr[1] === 0xF3 || arr[1] === 0xF2)) return 'audio/mpeg';
        // WAV
        if (arr[0] === 0x52 && arr[1] === 0x49 && arr[2] === 0x46 && arr[3] === 0x46 && arr[8] === 0x57 && arr[9] === 0x41 && arr[10] === 0x56 && arr[11] === 0x45) return 'audio/wav';
        // OGG
        if (arr[0] === 0x4F && arr[1] === 0x67 && arr[2] === 0x67 && arr[3] === 0x53) return 'audio/ogg';
        // WEBM
        if (arr[0] === 0x1A && arr[1] === 0x45 && arr[2] === 0xDF && arr[3] === 0xA3) return 'video/webm';
        
        // MP4 / M4A
        if (arr[4] === 0x66 && arr[5] === 0x74 && arr[6] === 0x79 && arr[7] === 0x70) {
            const brand = String.fromCharCode(arr[8], arr[9], arr[10], arr[11]);
            if (brand.includes('m4a') || brand.includes('M4A')) return 'audio/mp4';
            return 'video/mp4';
        }
        
        return defaultType;
    },

    getYouTubeInfo: function (url) {
        if (!url || typeof url !== 'string') return null;
        const cleanUrl = url.trim();
        if (!/(?:youtube\.com|youtu\.be|youtube-nocookie\.com)/i.test(cleanUrl)) {
            return null;
        }

        let videoId = '';
        const shortMatch = cleanUrl.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/i);
        if (shortMatch) {
            videoId = shortMatch[1];
        }
        if (!videoId) {
            const pathMatch = cleanUrl.match(/\/(?:shorts|live|embed|v)\/([a-zA-Z0-9_-]{11})/i);
            if (pathMatch) {
                videoId = pathMatch[1];
            }
        }
        if (!videoId) {
            const vParamMatch = cleanUrl.match(/[?&]v=([a-zA-Z0-9_-]{11})/i);
            if (vParamMatch) {
                videoId = vParamMatch[1];
            }
        }
        if (!videoId) {
            const fallbackMatch = cleanUrl.match(/(?:youtube(?:-nocookie)?\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/ ]{11})/i);
            if (fallbackMatch) {
                videoId = fallbackMatch[1];
            }
        }
        if (!videoId) return null;

        let startSec = 0;
        const tMatch = cleanUrl.match(/[?&](?:t|start)=([0-9hms]+)/i);
        if (tMatch) {
            const tVal = tMatch[1];
            if (/^\d+$/.test(tVal)) {
                startSec = parseInt(tVal, 10);
            } else {
                const h = (tVal.match(/(\d+)h/i) || [])[1] || 0;
                const m = (tVal.match(/(\d+)m/i) || [])[1] || 0;
                const s = (tVal.match(/(\d+)s/i) || [])[1] || 0;
                startSec = (parseInt(h, 10) * 3600) + (parseInt(m, 10) * 60) + parseInt(s, 10);
            }
        }

        const embedParams = ['autoplay=1', 'rel=0', 'controls=1', 'modestbranding=1'];
        if (startSec > 0) embedParams.push(`start=${startSec}`);

        return {
            videoId: videoId,
            start: startSec,
            embedUrl: `https://www.youtube.com/embed/${videoId}?${embedParams.join('&')}`
        };
    },

    getVimeoInfo: function (url) {
        if (!url || typeof url !== 'string') return null;
        const cleanUrl = url.trim();
        const vimeoMatch = cleanUrl.match(/(?:vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/[^\/]*\/videos\/|album\/(?:\d+\/)?video\/|video\/|)(\d+)|player\.vimeo\.com\/video\/(\d+))/i);
        const vimeoId = vimeoMatch ? (vimeoMatch[1] || vimeoMatch[2]) : null;
        if (!vimeoId) return null;
        return {
            videoId: vimeoId,
            embedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1`
        };
    },

    classifyMedia: function (url) {
        if (!url || typeof url !== 'string') {
            return { type: 'unknown', icon: 'fa-solid fa-file', color: '#64748b', badge: 'Dosya', title: 'Dosya' };
        }
        const u = url.trim();
        const lower = u.toLowerCase();

        // 1. YouTube
        const yt = this.getYouTubeInfo(u);
        if (yt) {
            return {
                type: 'youtube',
                videoId: yt.videoId,
                start: yt.start,
                embedUrl: yt.embedUrl,
                icon: 'fa-brands fa-youtube',
                color: '#ef4444',
                badge: 'YouTube Video',
                title: 'YouTube Medya Oynatıcı'
            };
        }

        // 2. Vimeo
        const vm = this.getVimeoInfo(u);
        if (vm) {
            return {
                type: 'vimeo',
                videoId: vm.videoId,
                embedUrl: vm.embedUrl,
                icon: 'fa-brands fa-vimeo',
                color: '#00adef',
                badge: 'Vimeo Video',
                title: 'Vimeo Medya Oynatıcı'
            };
        }

        // 3. Google Drive ID
        let driveId = null;
        if (lower.includes('drive.google.com') || lower.includes('docs.google.com')) {
            const parts = u.match(/\/d\/([a-zA-Z0-9_-]+)/) || 
                          u.match(/[?&]id=([a-zA-Z0-9_-]+)/) || 
                          u.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
                          u.match(/\/open\?id=([a-zA-Z0-9_-]+)/);
            if (parts) driveId = parts[1];
        }

        // 4. Extensions and URL semantic hints
        const isVideoExt = /\.(mp4|m4v|webm|mov|avi|mkv|ogv)(\?|#|$)/i.test(u);
        const hasVideoHint = lower.includes('video') && !lower.includes('audio') && !lower.includes('ses');

        const isAudioExt = /\.(mp3|wav|ogg|m4a|aac|flac|wma|opus|mpeg)(\?|#|$)/i.test(u);
        const hasAudioHint = (lower.includes('audio') || lower.includes('ses') || lower.includes('sound') || lower.includes('dinleme') || lower.includes('listening')) && !lower.includes('video');

        const isImage = /\.(jpg|jpeg|png|gif|webp|svg)(\?|#|$)/i.test(u) || lower.includes('gorsel') || lower.includes('resim');
        const isPdf = /\.pdf(\?|#|$)/i.test(u) || lower.includes('pdf');

        if (isImage) {
            return { type: 'image', icon: 'fa-solid fa-image', color: '#10b981', badge: 'Görsel', title: 'Görsel Önizleme', driveId: driveId };
        }
        if (isPdf) {
            return { type: 'pdf', icon: 'fa-solid fa-file-pdf', color: '#ef4444', badge: 'PDF Belgesi', title: 'PDF Önizleme', driveId: driveId };
        }
        if (isVideoExt || hasVideoHint) {
            return { type: 'video', icon: 'fa-solid fa-file-video', color: '#8b5cf6', badge: 'Video', title: 'Video Oynatıcı', driveId: driveId };
        }
        if (isAudioExt || hasAudioHint) {
            return { type: 'audio', icon: 'fa-solid fa-file-audio', color: '#06b6d4', badge: 'Ses Kaydı', title: 'Ses Oynatıcı', driveId: driveId };
        }

        if (driveId) {
            return { type: 'drive_media', icon: 'fa-brands fa-google-drive', color: '#3b82f6', badge: 'Drive Medya', title: 'Google Drive Medya', driveId: driveId };
        }

        return { type: 'generic_media', icon: 'fa-solid fa-play', color: '#10b981', badge: 'Medya', title: 'Medya Oynatıcı', driveId: null };
    },

    detectMimeTypeOnline: async function (url) {
        if (!url) return 'application/octet-stream';
        const lowerUrl = url.toLowerCase();

        // 1. Uzantı kontrolü (En hızlı yöntem, ağ gerektirmez)
        if (lowerUrl.match(/\.(mp4|m4v)$/)) return 'video/mp4';
        if (lowerUrl.match(/\.webm$/)) return 'video/webm';
        if (lowerUrl.match(/\.(mp3|mpeg)$/)) return 'audio/mpeg';
        if (lowerUrl.match(/\.wav$/)) return 'audio/wav';
        if (lowerUrl.match(/\.ogg$/)) return 'audio/ogg';
        if (lowerUrl.match(/\.pdf$/)) return 'application/pdf';
        if (lowerUrl.match(/\.(jpg|jpeg)$/)) return 'image/jpeg';
        if (lowerUrl.match(/\.png$/)) return 'image/png';
        if (lowerUrl.match(/\.gif$/)) return 'image/gif';
        if (lowerUrl.match(/\.webp$/)) return 'image/webp';

        // 2. Google Drive ID Çıkarma
        let driveId = null;
        if (url.includes('drive.google.com') || url.includes('docs.google.com')) {
            const parts = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || 
                          url.match(/[?&]id=([a-zA-Z0-9_-]+)/) || 
                          url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
                          url.match(/\/open\?id=([a-zA-Z0-9_-]+)/);
            if (parts) driveId = parts[1];
        }

        // 3. İlk chunk indirme & abort (Sadece ilk birkaç KB indirilip bağlantı kesilir!)
        const targetUrls = [];
        if (driveId) {
            targetUrls.push(`https://drive.google.com/uc?export=download&id=${driveId}`);
            targetUrls.push(`https://drive.usercontent.google.com/download?id=${driveId}&export=download`);
        } else {
            targetUrls.push(url);
        }

        const proxies = [
            "https://corsproxy.io/?",
            "https://api.allorigins.win/raw?url=",
            "https://api.codetabs.com/v1/proxy?quest="
        ];

        const fetchFirstChunk = async (fetchUrl) => {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3000);
            try {
                const res = await fetch(fetchUrl, { signal: controller.signal });
                if (!res.ok) throw new Error("Status " + res.status);
                const reader = res.body.getReader();
                const { value, done } = await reader.read();
                clearTimeout(timeoutId);
                reader.cancel(); // Kalan indirmeyi anında iptal et!
                if (value && value.length > 0) {
                    return value.buffer;
                }
            } catch (e) {
                clearTimeout(timeoutId);
                return null;
            }
            return null;
        };

        // Google Drive değilse önce doğrudan dene
        if (!driveId) {
            const buf = await fetchFirstChunk(url);
            if (buf) {
                const mime = this.detectMimeType(buf);
                if (mime !== 'application/octet-stream') return mime;
            }
        }

        // CORS Proxyleri üzerinden ilk paketleri çekmeyi dene
        for (const tUrl of targetUrls) {
            for (const proxy of proxies) {
                const proxyUrl = proxy + encodeURIComponent(tUrl);
                const buf = await fetchFirstChunk(proxyUrl);
                if (buf) {
                    const mime = this.detectMimeType(buf);
                    if (mime !== 'application/octet-stream') return mime;
                }
            }
        }

        // Anahtar kelime eşleştirmesi (Fallback)
        if (lowerUrl.includes('video') || lowerUrl.includes('movie')) return 'video/mp4';
        if (lowerUrl.includes('audio') || lowerUrl.includes('sound') || lowerUrl.includes('music')) return 'audio/mpeg';

        return 'application/octet-stream';
    },

    _idbFileCache: null,
    _initIdb: function() {
        if (this._idbFileCache) return this._idbFileCache;
        this._idbFileCache = new Promise((resolve) => {
            try {
                const req = indexedDB.open('klbk_files', 1);
                req.onupgradeneeded = (e) => {
                    const db = e.target.result;
                    if (!db.objectStoreNames.contains('cache')) db.createObjectStore('cache');
                };
                req.onsuccess = (e) => resolve(e.target.result);
                req.onerror = () => resolve(null);
            } catch(e) { resolve(null); }
        });
        return this._idbFileCache;
    },
    _getIdbCache: async function(url) {
        try {
            const db = await this._initIdb();
            if (!db) return null;
            return new Promise((resolve) => {
                const tx = db.transaction('cache', 'readonly');
                const req = tx.objectStore('cache').get(url);
                req.onsuccess = () => resolve(req.result ? req.result.buffer : null);
                req.onerror = () => resolve(null);
            });
        } catch(e) { return null; }
    },
    _setIdbCache: async function(url, buffer) {
        try {
            const db = await this._initIdb();
            if (!db) return;
            return new Promise((resolve) => {
                const tx = db.transaction('cache', 'readwrite');
                const req = tx.objectStore('cache').put({ buffer: buffer, ts: Date.now() }, url);
                req.onsuccess = () => resolve();
                req.onerror = () => resolve();
            });
        } catch(e) {}
    },

    getFileBytes: async function (url) {
        if (!url) return null;
        if (typeof window !== 'undefined' && window.location && window.location.protocol.startsWith('http')) {
            if (typeof url === 'string' && (url.startsWith('file:') || /^[a-zA-Z]:[\\\/]/.test(url))) {
                console.warn("[getFileBytes] Web ortamında yerel dosya yolu (file:///) güvenlik nedeniyle taranamaz:", url);
                return null;
            }
        }
        if (typeof url === 'string' && /(?:youtube\.com|youtu\.be|youtube-nocookie\.com|vimeo\.com)/i.test(url)) {
            console.warn("[getFileBytes] Harici platform URL'leri doğrudan indirilemez:", url);
            return null;
        }
        if (this._fileBytesCache[url]) return this._fileBytesCache[url];

        if (!this._activePromises) this._activePromises = {};
        if (this._activePromises[url]) {
            console.log(`[Request Coalescing] Reusing active promise for: ${url}`);
            return this._activePromises[url];
        }

        const promise = (async () => {
            try {
                // IndexedDB kalıcı önbellek kontrolü (Hız Optimizasyonu)
                const idbBuffer = await this._getIdbCache(url);
                if (idbBuffer && this.validateBuffer(idbBuffer)) {
                    console.log(`[IDB Cache Hit]: ${url}`);
                    this._fileBytesCache[url] = idbBuffer;
                    return idbBuffer;
                }

                // Data URI ise proxy veya Drive mantığını tamamen atla
                if (url.startsWith('data:')) {
                    try {
                        const res = await fetch(url);
                        const buf = await res.arrayBuffer();
                        this._fileBytesCache[url] = buf;
                        this._setIdbCache(url, buf);
                        return buf;
                    } catch (e) { return null; }
                }

                let driveId = null;
                // Gelişmiş Google Drive ID çıkarma regexi
                if (url.includes('drive.google.com') || url.includes('docs.google.com')) {
                    const parts = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || 
                                  url.match(/[?&]id=([a-zA-Z0-9_-]+)/) || 
                                  url.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) ||
                                  url.match(/\/open\?id=([a-zA-Z0-9_-]+)/);
                    if (parts) driveId = parts[1];
                }

                const fetchWithRetry = async (targetUrl, useTimeout = true) => {
                    const controller = new AbortController();
                    const timeoutId = useTimeout ? setTimeout(() => controller.abort(), 12000) : null;
                    
                    try {
                        const response = await fetch(targetUrl, { signal: controller.signal });
                        if (timeoutId) clearTimeout(timeoutId);
                        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
                        
                        // Google Drive "Virus Scan" veya "Large File" onay sayfasını kontrol et
                        const contentType = response.headers.get('content-type');
                        if (contentType && contentType.includes('text/html')) {
                            const html = await response.text();
                            if (html.includes('confirm=')) {
                                const confirmToken = html.match(/confirm=([a-zA-Z0-9_-]+)/)?.[1];
                                if (confirmToken) {
                                    const newUrl = targetUrl + (targetUrl.includes('?') ? '&' : '?') + 'confirm=' + confirmToken;
                                    const retryRes = await fetch(newUrl);
                                    return await retryRes.arrayBuffer();
                                }
                            }
                            throw new Error("Google Drive Preview page returned instead of file.");
                        }
                        return await response.arrayBuffer();
                    } catch (e) {
                        if (timeoutId) clearTimeout(timeoutId);
                        return null;
                    }
                };

                const promises = [];

                // 1. Kendi Sunucu Drive Proxy'miz (En hızlı ve güvenilir yöntem)
                const isHttpOrigin = typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:');
                if (driveId && isHttpOrigin) {
                    promises.push(
                        fetchWithRetry(`/api/drive_proxy?id=${encodeURIComponent(driveId)}`, true).then(buf => {
                            if (buf && this.validateBuffer(buf)) return buf;
                            throw new Error("Invalid buffer from /api/drive_proxy");
                        })
                    );
                }

                // 2. Direct URLs (`drive.usercontent.google.com` CORS `Access-Control-Allow-Origin: *` destekler)
                const directUrls = [];
                if (driveId) {
                    directUrls.push(`https://drive.usercontent.google.com/download?id=${driveId}&export=download`);
                    directUrls.push(`https://drive.google.com/uc?export=download&id=${driveId}`);
                    promises.push(
                        fetchWithRetry(`https://drive.usercontent.google.com/download?id=${driveId}&export=download`, true).then(buf => {
                            if (buf && this.validateBuffer(buf)) return buf;
                            throw new Error("Invalid buffer from drive.usercontent");
                        })
                    );
                } else {
                    directUrls.push(url);
                    for (const dUrl of directUrls) {
                        promises.push(
                            fetchWithRetry(dUrl, true).then(buf => {
                                if (buf && this.validateBuffer(buf)) return buf;
                                throw new Error("Invalid buffer from direct URL");
                            })
                        );
                    }
                }

                // 3. CORS Proxies (Only used as a fallback if everything else fails)
                const runCorsProxies = async () => {
                    if (!url.startsWith('http')) return null;
                    const proxies = [
                        "https://corsproxy.io/?",
                        "https://api.allorigins.win/raw?url="
                    ];
                    const corsPromises = [];
                    for (const proxy of proxies) {
                        for (const dUrl of directUrls) {
                            const pUrl = proxy + encodeURIComponent(dUrl);
                            corsPromises.push(
                                 fetchWithRetry(pUrl, true).then(buf => {
                                      if (buf && this.validateBuffer(buf)) return buf;
                                      throw new Error("Invalid buffer from proxy");
                                 })
                            );
                        }
                    }
                    return Promise.any(corsPromises);
                };

                try {
                    // First race GAS proxy and Direct URLs
                    console.log(`Dosya indiriliyor (Direct/GAS): ${url}`);
                    const successBuffer = await Promise.any(promises);
                    console.log(`Dosya başarıyla indirildi: ${url} (${successBuffer.byteLength} bytes)`);
                    this._fileBytesCache[url] = successBuffer;
                    this._setIdbCache(url, successBuffer);
                    return successBuffer;
                } catch (e) {
                    console.warn(`Doğrudan indirme başarısız (${url}), proxy deneniyor...`, e);
                    // If all reliable methods fail, fallback to CORS proxies
                    try {
                        const proxyBuffer = await runCorsProxies();
                        if (proxyBuffer) {
                            console.log(`Dosya proxy üzerinden indirildi: ${url}`);
                            this._fileBytesCache[url] = proxyBuffer;
                            this._setIdbCache(url, proxyBuffer);
                        }
                        return proxyBuffer;
                    } catch (e2) {
                        console.error(`Dosya indirme TAMAMEN başarısız: ${url}`, e2);
                        return null;
                    }
                }
            } finally {
                delete this._activePromises[url];
            }
        })();

        this._activePromises[url] = promise;
        return promise;
    },

    loadRequiredFonts: async function (pdfDoc) {
        if (typeof PDFLib === 'undefined') return {};
        
        // Fontkit'i kaydet ! (Özel TTF fontlarını yükleyebilmek için ÇOK ÖNEMLİ)
        if (typeof window !== 'undefined' && window.fontkit) {
            pdfDoc.registerFontkit(window.fontkit);
        } else if (typeof fontkit !== 'undefined') {
            pdfDoc.registerFontkit(fontkit);
        }

        const { StandardFonts } = PDFLib;
        
        const [helveticaBold, helvetica] = await Promise.all([
            pdfDoc.embedFont(StandardFonts.HelveticaBold),
            pdfDoc.embedFont(StandardFonts.Helvetica)
        ]);

        const customFonts = {
            mainFont: helveticaBold,
            schoolFont: helveticaBold,
            nameFont: helveticaBold,
            normalFont: helvetica
        };

        try {
            // Sadece ana baz fontu (Roboto) yükle. 
            // Okul ve isim fontları renderStudentPDFHeader içinde dinamik olarak yüklenecektir.
            const robotoUrl = 'https://cdnjs.cloudflare.com/ajax/libs/pdfmake/0.2.7/fonts/Roboto/Roboto-Medium.ttf';
            const robotoBytes = await this.getFileBytes(robotoUrl);

            if (robotoBytes) {
                const robotoFont = await pdfDoc.embedFont(robotoBytes);
                customFonts.mainFont = robotoFont;
                customFonts.schoolFont = robotoFont;
                customFonts.nameFont = robotoFont;
            }
            
            // Arial fontunu yükle (Puan ve sabit metinler için kullanıcı isteği)
            try {
                const arialBytes = await this.getFileBytes('fonts/arial.ttf');
                if (arialBytes) {
                    customFonts.infoFont = await pdfDoc.embedFont(arialBytes);
                }
            } catch (ae) { console.warn("Arial yüklenemedi, Helvetica kullanılacak."); }

        } catch (e) {
            console.warn("Temel font yükleme hatası (Roboto):", e);
        }

        return customFonts;
    },

    // --- Görevli & Yedek Öğretmen Engine ---
    getSchoolTeachers: async function () {
        try {
            const res = await fetch(`${this.firebaseDatabaseUrl}/app_store/klbk_users.json?_t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
                const usersDb = await res.json();
                if (!usersDb) return {};
                
                const myStoreKey = this._getStorageKey();
                let schoolTeachers = {};
                for (let [uname, u] of Object.entries(usersDb)) {
                    if (uname === 'admin' || u.role === 'admin' || u.role === 'master' || (u.storeKey || `klbk_data_${uname}`) === myStoreKey || myStoreKey === 'klbk_data_admin') {
                        if (uname !== 'admin' && uname !== '@arız@' && uname !== '@rız@') {
                            schoolTeachers[uname] = { ...u, uname: uname };
                        }
                    }
                }
                // Fallback: If storeKey filter produced empty result, load all school teachers from usersDb
                if (Object.keys(schoolTeachers).length === 0) {
                    for (let [uname, u] of Object.entries(usersDb)) {
                        if (uname !== 'admin' && uname !== '@arız@' && uname !== '@rız@' && u && u.name) {
                            schoolTeachers[uname] = { ...u, uname: uname };
                        }
                    }
                }
                try {
                    localStorage.setItem('klbk_cached_teachers_db', JSON.stringify(schoolTeachers));
                } catch (e) {}
                return schoolTeachers;
            }
        } catch (e) {
            console.error("Failed to fetch school teachers:", e);
        }
        try {
            const cached = localStorage.getItem('klbk_cached_teachers_db');
            if (cached) return JSON.parse(cached);
        } catch (e) {}
        return {};
    },

    calculateExamTeachers: function (session, teachersDb) {
        let result = {
            classrooms: {},      // roomName -> { gorevli: "", yedekler: [] }
            globalSpares: []     // list of { name: "", uname: "", role: "", hasLaterClasses: bool, hasAnyClassThisDay: bool }
        };

        if (!session || !teachersDb || Object.keys(teachersDb).length === 0) return result;

        const parseDay = (dateStr) => {
            if (!dateStr) return null;
            let ds = String(dateStr).trim();
            if (ds.includes('.')) {
                const parts = ds.split('.');
                if (parts.length === 3) {
                    const day = parts[0].trim().padStart(2, '0');
                    const month = parts[1].trim().padStart(2, '0');
                    const year = parts[2].trim();
                    ds = `${year}-${month}-${day}`;
                }
            } else if (ds.includes('/')) {
                const parts = ds.split('/');
                if (parts.length === 3) {
                    const day = parts[0].trim().padStart(2, '0');
                    const month = parts[1].trim().padStart(2, '0');
                    const year = parts[2].trim();
                    ds = `${year}-${month}-${day}`;
                }
            }
            const d = new Date(ds + 'T00:00:00');
            if (isNaN(d.getTime())) return null;
            const days = ['Pz', 'Pa', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct'];
            return days[d.getDay()];
        };

        const examDay = parseDay(session.date);
        const timeStr = (session.time || '').trim();
        const examHourMatch = timeStr.match(/\d+/);
        let examHourNum = examHourMatch ? examHourMatch[0] : null;
        if (timeStr.includes(':')) {
            examHourNum = null; // Do not treat clock hour as a lesson number
        }

        if (!examDay || !timeStr) return result;

        const school = this.getSchoolSettings() || {};
        const lessonTimes = school.lessonTimes || {};
        
        // Saatten ders numarasını bul (Örn: "09:00" -> "1" veya o saate karşılık gelen en yakın/uygun ders saati)
        let mappedLessonNum = null;
        if (timeStr.includes(':')) {
            // 1. Önce tam başlangıç saati eşleşmesine bak
            for (let i = 1; i <= 20; i++) {
                if (lessonTimes[`${i}_start`] === timeStr) {
                    mappedLessonNum = String(i);
                    break;
                }
            }
            // 2. Tam eşleşme yoksa, dersin başlangıç ve bitiş aralığına bak
            if (!mappedLessonNum) {
                for (let i = 1; i <= 20; i++) {
                    const start = lessonTimes[`${i}_start`];
                    const end = lessonTimes[`${i}_end`];
                    if (start && end) {
                        if (timeStr >= start && timeStr <= end) {
                            mappedLessonNum = String(i);
                            break;
                        }
                    }
                }
            }
            // 3. Hala bulunamadıysa (teneffüste ise), o saate en yakın ders saatine eşle
            if (!mappedLessonNum) {
                let closestLesson = null;
                let minDiff = Infinity;
                for (let i = 1; i <= 20; i++) {
                    const start = lessonTimes[`${i}_start`];
                    if (start) {
                        const [sh, sm] = start.split(':').map(Number);
                        const [th, tm] = timeStr.split(':').map(Number);
                        const diff = Math.abs((sh * 60 + sm) - (th * 60 + tm));
                        if (diff < minDiff) {
                            minDiff = diff;
                            closestLesson = String(i);
                        }
                    }
                }
                if (closestLesson) {
                    mappedLessonNum = closestLesson;
                }
            }
        }

        const normalizeClass = (val) => String(val).toUpperCase().replace(/[^A-Z0-9ĞÜŞİÖÇ]/gi, '');
        
        let assignments = {};

        Object.entries(teachersDb).forEach(([uname, t]) => {
            const sched = t.schedule || {};
            const daySched = sched[examDay] || {};

            const hasAnyClassThisDay = Object.values(daySched).some(v => v && v !== '-');
            
            // Try matching by exact string first, then mapped lesson number, then by first number found
            let assignedClassAtThisHourRaw = daySched[timeStr];
            
            if (!assignedClassAtThisHourRaw && mappedLessonNum) {
                assignedClassAtThisHourRaw = daySched[mappedLessonNum];
            }

            if (!assignedClassAtThisHourRaw && examHourNum) {
                const cleanHourNum = parseInt(examHourNum).toString();
                assignedClassAtThisHourRaw = daySched[cleanHourNum];
            }
            
            const assignedClassAtThisHour = (assignedClassAtThisHourRaw && assignedClassAtThisHourRaw !== '-') ? assignedClassAtThisHourRaw : null;

            if (assignedClassAtThisHour) {
                const normalizedRoom = normalizeClass(assignedClassAtThisHour);
                if (!assignments[normalizedRoom]) {
                    assignments[normalizedRoom] = { ogretmenler: [], idareciler: [], origMatches: [] };
                }
                
                // Keep track of the original class name match
                if (!assignments[normalizedRoom].origMatches.includes(assignedClassAtThisHour)) {
                    assignments[normalizedRoom].origMatches.push(assignedClassAtThisHour);
                }

                if (t.role === 'idareci' || t.role === 'mudur' || t.role === 'mudur_basyardimcisi' || t.role === 'mudur_yardimcisi' || t.role === 'admin' || t.role === 'master') {
                    assignments[normalizedRoom].idareciler.push({ uname, name: this.formatTeacherName(t.name), role: t.role });
                } else {
                    assignments[normalizedRoom].ogretmenler.push({ uname, name: this.formatTeacherName(t.name), role: t.role });
                }
            } else {
                // Bu ders saatinde boşta
                let currentHourKey = null;
                if (daySched[timeStr]) currentHourKey = timeStr;
                else if (mappedLessonNum && daySched[mappedLessonNum]) currentHourKey = mappedLessonNum;
                else if (examHourNum) {
                    const clean = parseInt(examHourNum).toString();
                    if (daySched[clean]) currentHourKey = clean;
                }
                
                let hasLaterClasses = false;
                const refHour = parseInt(currentHourKey || mappedLessonNum || examHourNum || 0);
                if (refHour > 0) {
                    hasLaterClasses = Object.entries(daySched).some(([h, v]) => {
                        let hNum = parseInt(h);
                        if (isNaN(hNum) && h.includes(':')) {
                            for (let i = 1; i <= 20; i++) {
                                if (lessonTimes[`${i}_start`] === h) {
                                    hNum = i;
                                    break;
                                }
                            }
                        }
                        return !isNaN(hNum) && hNum > refHour && v && v !== '-';
                    });
                }

                const isIdareci = t.role === 'idareci' || t.role === 'mudur' || t.role === 'mudur_basyardimcisi' || t.role === 'mudur_yardimcisi' || t.role === 'admin' || t.role === 'master';
                
                // Gelişmiş Yedek Gözetmen Uygunluk Algoritması:
                // Sadece dersi başlamış veya dersi sınav saatinde de olanlar, artı dersi biteli 1 saat olmuş olanlar yedek gözetmen olabilir.
                let isEligibleSpare = isIdareci;
                if (!isEligibleSpare) {
                    const activeHours = [];
                    Object.entries(daySched).forEach(([key, val]) => {
                        if (val && val !== '-') {
                            let hNum = parseInt(key);
                            if (isNaN(hNum) && key.includes(':')) {
                                for (let i = 1; i <= 20; i++) {
                                    if (lessonTimes[`${i}_start`] === key) {
                                        hNum = i;
                                        break;
                                    }
                                }
                            }
                            if (!isNaN(hNum) && hNum > 0) {
                                activeHours.push(hNum);
                            }
                        }
                    });

                    if (activeHours.length > 0) {
                        const firstLesson = Math.min(...activeHours);
                        const lastLesson = Math.max(...activeHours);
                        const examHour = parseInt(mappedLessonNum || examHourNum || 0);
                        if (examHour > 0) {
                            isEligibleSpare = (examHour >= firstLesson && examHour <= lastLesson + 1);
                        }
                    }
                }
                
                if (isEligibleSpare) {
                    result.globalSpares.push({ 
                        uname, 
                        name: this.formatTeacherName(t.name), 
                        role: t.role,
                        hasLaterClasses,
                        hasAnyClassThisDay
                    });
                }
            }
        });

        // Loop over the known rooms in the session to properly link them up
        if (session.results) {
            // Stable hash function to alternate between teachers deterministically across different sessions
            const getHash = (str) => {
                let hash = 0;
                if (!str) return hash;
                for (let i = 0; i < str.length; i++) {
                    hash = (hash << 5) - hash + str.charCodeAt(i);
                    hash |= 0;
                }
                return Math.abs(hash);
            };
            const sessionHash = getHash(session.id || session.name || "");

            session.results.forEach(room => {
                const normRoom = normalizeClass(room.name);
                const assignmentMatch = assignments[normRoom];
                
                let classroomInfo = { gorevli: "", yedekler: [] };

                if (assignmentMatch) {
                    if (assignmentMatch.ogretmenler.length > 0) {
                        const chosenIdx = sessionHash % assignmentMatch.ogretmenler.length;
                        const chosenTeacher = assignmentMatch.ogretmenler[chosenIdx];
                        classroomInfo.gorevli = chosenTeacher.name;
                        
                        const extras = [
                            ...assignmentMatch.ogretmenler.slice(0, chosenIdx),
                            ...assignmentMatch.ogretmenler.slice(chosenIdx + 1)
                        ];
                        extras.forEach(extra => {
                            const t = teachersDb[extra.uname];
                            const daySched = (t && t.schedule) ? (t.schedule[examDay] || {}) : {};
                            const refHour = parseInt(mappedLessonNum || examHourNum || 0);
                            result.globalSpares.push({
                                ...extra,
                                isDouble: true,
                                hasLaterClasses: Object.entries(daySched).some(([h, v]) => parseInt(h) > refHour && v && v !== '-'),
                                hasAnyClassThisDay: Object.values(daySched).some(v => v && v !== '-')
                            });
                        });
                        assignmentMatch.idareciler.forEach(idr => {
                            const t = teachersDb[idr.uname];
                            const daySched = (t && t.schedule) ? (t.schedule[examDay] || {}) : {};
                            const refHour = parseInt(mappedLessonNum || examHourNum || 0);
                            result.globalSpares.push({
                                ...idr,
                                isDouble: true,
                                hasLaterClasses: Object.entries(daySched).some(([h, v]) => parseInt(h) > refHour && v && v !== '-'),
                                hasAnyClassThisDay: Object.values(daySched).some(v => v && v !== '-')
                            });
                        });
                    } else if (assignmentMatch.idareciler.length > 0) {
                        const chosenIdx = sessionHash % assignmentMatch.idareciler.length;
                        const chosenIdr = assignmentMatch.idareciler[chosenIdx];
                        classroomInfo.gorevli = chosenIdr.name + " (İdare)";
                        
                        const extras = [
                            ...assignmentMatch.idareciler.slice(0, chosenIdx),
                            ...assignmentMatch.idareciler.slice(chosenIdx + 1)
                        ];
                        extras.forEach(extra => {
                            const t = teachersDb[extra.uname];
                            const daySched = (t && t.schedule) ? (t.schedule[examDay] || {}) : {};
                            const refHour = parseInt(mappedLessonNum || examHourNum || 0);
                            result.globalSpares.push({
                                ...extra,
                                isDouble: true,
                                hasLaterClasses: Object.entries(daySched).some(([h, v]) => parseInt(h) > refHour && v && v !== '-'),
                                hasAnyClassThisDay: Object.values(daySched).some(v => v && v !== '-')
                            });
                        });
                    }
                }
                if (session.customProctors && session.customProctors[room.name]) {
                    const originalName = classroomInfo.gorevli;
                    const customName = session.customProctors[room.name];
                    
                    if (originalName && originalName !== customName && originalName !== "Belirlenmedi") {
                        const cleanName = originalName.replace(" (İdare)", "").trim();
                        const tMatchEntry = Object.entries(teachersDb).find(([uKey, t]) => {
                            if (!t || !t.name || !cleanName) return false;
                            const tNameClean = t.name.trim().toLocaleUpperCase('tr-TR').replace(/I/g, 'İ');
                            const cNameClean = cleanName.toLocaleUpperCase('tr-TR').replace(/I/g, 'İ');
                            return t.name === cleanName || tNameClean === cNameClean;
                        });
                        
                        if (tMatchEntry) {
                            const [uKey, tMatch] = tMatchEntry;
                            result.globalSpares.push({
                                uname: tMatch.uname || uKey,
                                name: cleanName + (originalName.includes(" (İdare)") ? " (İdare)" : ""),
                                role: tMatch.role,
                                isDouble: false,
                                hasLaterClasses: false,
                                hasAnyClassThisDay: true
                            });
                        }
                    }
                    classroomInfo.gorevli = customName;
                }
                
                result.classrooms[room.name] = classroomInfo;
            });
        }

        // Eğer yedeklerden biri gözetmen (custom veya otomatik) yapılmışsa yedek listesinden çıkaralım
        const assignedProctors = Object.values(result.classrooms).map(c => c.gorevli);
        result.globalSpares = result.globalSpares.filter(spare => {
            return !assignedProctors.includes(spare.name) && 
                   !assignedProctors.includes(spare.name + " (İdare)");
        });

        // Aynı kişiyi birden fazla kez yedek listesinde göstermemek için benzersiz hale getirelim
        const uniqueSparesMap = new Map();
        result.globalSpares.forEach(spare => {
            if (!uniqueSparesMap.has(spare.name)) {
                uniqueSparesMap.set(spare.name, spare);
            }
        });
        result.globalSpares = Array.from(uniqueSparesMap.values());

        return result;
    }
};

window.DataManager = DataManager;

window.getHolidayInfo = function(dateObj) {
    const schoolSettings = (typeof DataManager !== 'undefined' && DataManager.getSchoolSettings) ? DataManager.getSchoolSettings() : null;
    const holidays = schoolSettings ? (schoolSettings.holidays || {}) : {};
    
    if (!dateObj || !holidays) return false;
    let dStr = typeof dateObj === 'string' ? dateObj : dateObj.toISOString().split('T')[0];
    let dObj = new Date(dStr);

    let month = dObj.getMonth() + 1;
    let day = dObj.getDate();
    
    if (month === 1 && day === 1) return "Yılbaşı";
    if (month === 4 && day === 23) return "Ulusal Egemenlik ve Çocuk Bayramı";
    if (month === 5 && day === 1) return "Emek ve Dayanışma Günü";
    if (month === 5 && day === 19) return "Atatürk'ü Anma, Gençlik ve Spor Bayramı";
    if (month === 7 && day === 15) return "Demokrasi ve Milli Birlik Günü";
    if (month === 8 && day === 30) return "Zafer Bayramı";
    if (month === 10 && day === 29) return "Cumhuriyet Bayramı";

    const checkRange = (start, end) => {
        if (!start || !end) return false;
        return dStr >= start && dStr <= end;
    };

    if (checkRange(holidays.term1_start, holidays.term1_end)) return "1. Dönem Ara Tatili";
    if (checkRange(holidays.semester_start, holidays.semester_end)) return "Sömestr Tatili";
    if (checkRange(holidays.term2_start, holidays.term2_end)) return "2. Dönem Ara Tatili";
    if (checkRange(holidays.summer_start, holidays.summer_end)) return "Yaz Tatili";
    if (checkRange(holidays.ramadan_start, holidays.ramadan_end)) return "Ramazan Bayramı";
    if (checkRange(holidays.kurban_start, holidays.kurban_end)) return "Kurban Bayramı";

    if (holidays.unplanned && Array.isArray(holidays.unplanned)) {
        for (let u of holidays.unplanned) {
            if (u.date === dStr) return u.desc || "İdari/Plansız Tatil";
        }
    }
    return false;
};

window.autoUpdateStudentDuties = function(triggerSave = true, customStartDate = null) {
    try {
        let db = typeof DataManager !== 'undefined' ? DataManager._getData() : null;
        if (!db || !db.school || !db.school.studentDuties) return;
        
        let duties = db.school.studentDuties;
        let dutyLocations = duties.locations || [];
        let selectedClasses = duties.selectedClasses || [];
        let globalRule = duties.globalRule || 'sirayla';
        let plan = duties.plan || [];
        let exemptStudents = duties.exemptStudents || [];
        
        if (dutyLocations.length === 0 || selectedClasses.length === 0) return;
        
        // Eğer henüz hiç plan oluşturulmamışsa veya plan silinmişse, arka plan hook'ları (öğrenci ekle/sil) istem dışı plan üretmesin.
        if (!customStartDate && (!plan || plan.length === 0)) return;

        let allStudents = typeof DataManager !== 'undefined' ? DataManager.getStudents() : [];
        if (!allStudents || allStudents.length === 0) return;
        
        let shiftedPlan = typeof window.shiftStudentPlanDates === 'function' ? window.shiftStudentPlanDates(plan) : plan;
        
        let todayStr = new Date().toISOString().split('T')[0];
        let startDateStr = customStartDate || duties.lockedUntilDate || todayStr;
        
        let studentStats = {}; 
        selectedClasses.forEach(c => {
            allStudents.filter(s => s.class === c).forEach(s => {
                let id = c + '-' + (s.number || s.no || s.name || '-').toString().trim();
                studentStats[id] = 0;
            });
        });
        
        let pastPlanRaw = [];
        for (let i = 0; i < plan.length; i++) {
            let p = plan[i];
            let actualDate = p.date;
            
            // Seçilen tarihten önceki tüm nöbetler silinmeden aynen korunur
            if (actualDate < startDateStr) {
                if (!p.gender) {
                    let matchingStd = allStudents.find(s => (s.class === (p.className || p.class)) && String(s.number || s.no) === String(p.number));
                    if (matchingStd && typeof DataManager.getStudentGenderNormalized === 'function') {
                        p.gender = DataManager.getStudentGenderNormalized(matchingStd);
                    }
                }
                pastPlanRaw.push(p);
                let id = (p.className || p.class) + '-' + String(p.number).trim();
                if (studentStats[id] !== undefined) {
                    studentStats[id]++;
                } else {
                    studentStats[id] = 1;
                }
            }
        }
        
        let workingDays = [];
        let parts = startDateStr.split('-');
        let d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        let maxLookAhead = 365;
        while(maxLookAhead > 0) {
            let dayOfWeek = d.getDay();
            if (dayOfWeek !== 0 && dayOfWeek !== 6) { 
                let y = d.getFullYear();
                let m = String(d.getMonth() + 1).padStart(2, '0');
                let day = String(d.getDate()).padStart(2, '0');
                let dStr = `${y}-${m}-${day}`;
                let isHoliday = typeof window.getHolidayInfo === 'function' ? window.getHolidayInfo(dStr) : false;
                if (!isHoliday) {
                    workingDays.push(dStr);
                }
            }
            d.setDate(d.getDate() + 1);
            maxLookAhead--;
        }
        
        let studentsByClass = {};
        selectedClasses.forEach(c => {
            studentsByClass[c] = allStudents.filter(s => s.class === c).sort((a,b) => parseInt(a.no || a.number) - parseInt(b.no || b.number));
        });

        const getStudentGenderNormalized = (student) => {
            if (!student) return '';
            let val = student.cinsiyet || student.Cinsiyet || student['Cinsiyeti'] || student['CİNSİYETİ'] || student.gender || student.Gender || student.cns || student.extra1 || '';
            let str = String(val).trim();
            if (!str) return '';
            let norm = str.replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase();
            if (norm === 'K' || norm.startsWith('KIZ') || norm.startsWith('KADIN') || norm.startsWith('BAYAN') || norm.startsWith('FEMALE') || norm.includes('(K') || norm.includes('KIZ')) {
                return 'Kız';
            }
            if (norm === 'E' || norm.startsWith('ERKEK') || norm.startsWith('BAY') || norm.startsWith('MALE') || norm.includes('(E') || norm.includes('ERKEK')) {
                return 'Erkek';
            }
            return str;
        };

        const isValidGender = (student, genderPref) => {
            if (!genderPref || genderPref === 'Farketmez' || genderPref === 'Hepsi') return true;
            let sg = getStudentGenderNormalized(student);
            if (!sg) return true; 
            
            let prefNorm = String(genderPref).replace(/İ/g, 'I').replace(/ı/g, 'i').toUpperCase();
            let isPrefFemale = (prefNorm === 'K' || prefNorm.includes('KIZ') || prefNorm.includes('KADIN') || prefNorm.includes('FEMALE'));
            let isPrefMale = (prefNorm === 'E' || prefNorm.includes('ERKEK') || prefNorm.includes('MALE'));
            
            if (isPrefFemale) return sg === 'Kız';
            if (isPrefMale) return sg === 'Erkek';
            return true;
        };
        
        let futurePlan = [];
        workingDays.forEach(dateStr => {
            let assignedToday = new Set(); 
            let classAssignmentsToday = {}; 
            selectedClasses.forEach(c => classAssignmentsToday[c] = 0);
            
            dutyLocations.forEach(loc => {
                for (let i = 0; i < loc.count; i++) {
                    let candidateStudents = [];
                    selectedClasses.forEach(c => {
                        if(studentsByClass[c]) {
                            studentsByClass[c].forEach(s => {
                                let num = (s.number || s.no || s.name || '-').toString().trim();
                                let id = c + '-' + num;
                                if (exemptStudents && exemptStudents.includes(id)) return;
                                
                                if (!assignedToday.has(id) && isValidGender(s, loc.gender)) {
                                    candidateStudents.push({
                                        student: s,
                                        id: id,
                                        class: c,
                                        count: studentStats[id] || 0,
                                        classOrder: selectedClasses.indexOf(c),
                                        number: parseInt(num)
                                    });
                                }
                            });
                        }
                    });
                    
                    if (candidateStudents.length === 0) return;
                    
                    candidateStudents.sort((a, b) => {
                        if (a.count !== b.count) return a.count - b.count;
                        if (globalRule === 'sirayla') {
                            if (a.classOrder !== b.classOrder) return a.classOrder - b.classOrder;
                            return a.number - b.number;
                        } else {
                            let aClassCount = classAssignmentsToday[a.class] || 0;
                            let bClassCount = classAssignmentsToday[b.class] || 0;
                            if (aClassCount !== bClassCount) return aClassCount - bClassCount;
                            if (a.classOrder !== b.classOrder) return a.classOrder - b.classOrder;
                            return a.number - b.number;
                        }
                    });
                    
                    let selected = candidateStudents[0];
                    let sGender = getStudentGenderNormalized(selected.student);
                    futurePlan.push({
                        date: dateStr, 
                        locId: loc.id,
                        locName: loc.name,
                        class: selected.class,
                        className: selected.class,
                        name: selected.student.name + ' ' + (selected.student.surname || ''),
                        number: selected.number,
                        gender: sGender
                    });
                    
                    assignedToday.add(selected.id);
                    if (studentStats[selected.id] !== undefined) studentStats[selected.id]++;
                    if (classAssignmentsToday[selected.class] !== undefined) classAssignmentsToday[selected.class]++;
                }
            });
        });
        
        db.school.studentDuties.plan = pastPlanRaw.concat(futurePlan);
        db.school.studentDuties.updatedAt = Date.now();
        
        if (triggerSave) {
            // Sadece memory'i update etme, storage'a da yaz (Eğer sonsuz döngü tehlikesi yoksa)
            DataManager._memoryData = db;
            DataManager._syncToCloud(db); 
            // _saveData çağırırsak recursive addStudent / update hooklara girebilir, bu yüzden manuel sync ediyoruz.
        }
    } catch(e) {
        console.error("Auto update student duties failed:", e);
    }
};


window.shiftStudentPlanDates = function(plan) {
    if (!plan || !Array.isArray(plan) || plan.length === 0) return plan;
    
    let uniqueDates = [...new Set(plan.map(p => p.date))].sort();
    if (uniqueDates.length === 0) return plan;
    
    let mapping = {};
    let currentCalcDate = new Date(uniqueDates[0] + "T00:00:00Z");
    
    for (let i = 0; i < uniqueDates.length; i++) {
        let origDate = uniqueDates[i];
        
        while (true) {
            let dStr = currentCalcDate.toISOString().split('T')[0];
            let getUtcDay = currentCalcDate.getUTCDay();
            let isWeekend = (getUtcDay === 0 || getUtcDay === 6);
            let isHoliday = (typeof window.getHolidayInfo === 'function') ? window.getHolidayInfo(dStr) : false;
            
            if (!isWeekend && !isHoliday) {
                mapping[origDate] = dStr;
                currentCalcDate.setUTCDate(currentCalcDate.getUTCDate() + 1);
                break;
            }
            currentCalcDate.setUTCDate(currentCalcDate.getUTCDate() + 1);
        }
    }
    
    return plan.map(p => {
        return {
            ...p,
            date: mapping[p.date]
        };
    });
};

window.quickAddUnplannedHoliday = async function() {
    let role = sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role');
    if (!role && typeof klbkUsers !== 'undefined' && window.currentUser && klbkUsers[window.currentUser.username]) {
        role = klbkUsers[window.currentUser.username].role;
    }
    const roleStr = (role || '').toLowerCase().trim();
    const isAdmin = ['admin', 'master', 'idareci', 'mudur', 'mudur_basyardimcisi', 'mudur_yardimcisi'].includes(roleStr) || 
                    roleStr.includes('müdür') || 
                    roleStr.includes('idareci') || 
                    roleStr.includes('mudur');
    
    if (!isAdmin) {
        Swal.fire('Yetkisiz', 'Bu işlemi yalnızca idareciler yapabilir.', 'error');
        return;
    }

    const { value: formValues } = await Swal.fire({
        title: 'Hızlı Tatil Ekle',
        html: `
            <div style="text-align:left; margin-bottom:10px;">
                <label style="font-weight:bold; font-size:14px;">Tatil Tarihi:</label>
                <input type="date" id="swal-hol-date" class="swal2-input" style="width: 90%; margin-top:5px; font-size:15px;" required>
            </div>
            <div style="text-align:left;">
                <label style="font-weight:bold; font-size:14px;">Açıklama / Adı:</label>
                <input type="text" id="swal-hol-desc" class="swal2-input" placeholder="Örn: Kar Tatili" style="width: 90%; margin-top:5px; font-size:15px;" required>
            </div>
        `,
        focusConfirm: false,
        showCancelButton: true,
        confirmButtonText: '<i class="fa-solid fa-save"></i> Kaydet',
        cancelButtonText: 'İptal',
        preConfirm: () => {
            const date = document.getElementById('swal-hol-date').value;
            const desc = document.getElementById('swal-hol-desc').value.trim();
            if (!date || !desc) {
                Swal.showValidationMessage('Lütfen tarih ve açıklama giriniz.');
                return false;
            }
            return { date, desc };
        }
    });

    if (formValues) {
        let school = DataManager.getSchoolSettings();
        if (!school.holidays) school.holidays = {};
        if (!school.holidays.unplanned) school.holidays.unplanned = [];
        
        const exists = school.holidays.unplanned.find(u => u.date === formValues.date);
        if (exists) {
            exists.desc = formValues.desc;
        } else {
            school.holidays.unplanned.push(formValues);
        }
        
        DataManager.saveSchoolSettings(school);
        Swal.fire('Başarılı', 'Tatil eklendi. Sayfa yenileniyor...', 'success').then(() => {
            location.reload();
        });
    }
};

window.manageUnplannedHolidays = async function(e) {
    if (e) e.preventDefault();
    
    let school = DataManager.getSchoolSettings();
    let unplanned = (school.holidays && school.holidays.unplanned) ? school.holidays.unplanned : [];
    
    if (unplanned.length === 0) {
        Swal.fire('Bilgi', 'Eklenmiş özel tatil bulunmuyor.', 'info');
        return;
    }
    
    // Format dates to DD.MM.YYYY
    let htmlContent = '<div style="max-height:300px; overflow-y:auto; text-align:left;">';
    unplanned.forEach((hol, idx) => {
        let parts = hol.date.split('-');
        let displayDate = parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : hol.date;
        htmlContent += `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; border-bottom:1px solid #e2e8f0;">
                <div>
                    <strong style="color:#1e293b;">${displayDate}</strong><br>
                    <span style="font-size:0.9em; color:#64748b;">${hol.desc}</span>
                </div>
                <button onclick="window.deleteUnplannedHoliday(${idx})" style="background:#fee2e2; color:#ef4444; border:none; padding:5px 10px; border-radius:4px; cursor:pointer;" title="Sil">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        `;
    });
    htmlContent += '</div>';

    Swal.fire({
        title: 'Eklenen Tatiller',
        html: htmlContent,
        showConfirmButton: true,
        confirmButtonText: 'Kapat'
    });
};

window.deleteUnplannedHoliday = function(idx) {
    let school = DataManager.getSchoolSettings();
    if (school.holidays && school.holidays.unplanned) {
        let deleted = school.holidays.unplanned.splice(idx, 1);
        DataManager.saveSchoolSettings(school);
        Swal.fire('Silindi', 'Tatil silindi.', 'success').then(() => {
            window.manageUnplannedHolidays(); // Reload modal if they want to delete more, or just reload page
            location.reload();
        });
    }
};

window.renderQuickHolidayButton = function(containerId, retries = 0) {
    let role = sessionStorage.getItem('klbk_role') || localStorage.getItem('klbk_role');
    if (!role && typeof klbkUsers !== 'undefined' && window.currentUser && klbkUsers[window.currentUser.username]) {
        role = klbkUsers[window.currentUser.username].role;
    }
    
    if (!role) {
        if (retries < 10) {
            // Try again in 500ms in case auth isn't fully loaded yet
            setTimeout(() => window.renderQuickHolidayButton(containerId, retries + 1), 500);
        }
        return;
    }
    
    const roleStr = (role || '').toLowerCase().trim();
    const isAdmin = ['admin', 'master', 'idareci', 'mudur', 'mudur_basyardimcisi', 'mudur_yardimcisi'].includes(roleStr) || 
                    roleStr.includes('müdür') || 
                    roleStr.includes('idareci') || 
                    roleStr.includes('mudur');
                    
    if (isAdmin) {
        const container = document.getElementById(containerId);
        if (container) {
            // Check if already added
            if (container.querySelector('.quick-holiday-btn')) return;
            
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn quick-holiday-btn';
            btn.style.cssText = 'background: #ef4444; color: white; border: none; border-radius: 6px; padding: 6px 12px; font-size: 0.85rem; font-weight: 500; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; box-shadow: 0 2px 4px rgba(239,68,68,0.3);';
            btn.innerHTML = '<i class="fa-solid fa-snowflake"></i> Tatil Ekle';
            btn.title = "Sol tık: Ekle | Sağ tık: Yönet";
            btn.onclick = window.quickAddUnplannedHoliday;
            btn.oncontextmenu = window.manageUnplannedHolidays;
            
            // Adjust container to flex if not already
            if (getComputedStyle(container).display !== 'flex') {
                container.style.display = 'flex';
                container.style.alignItems = 'center';
            }
            container.prepend(btn);
        }
    }
};

// --- UNIVERSAL FIREBASE INACTIVITY WATCHDOG ---
(function initKlbkSessionWatchdog() {
    if (typeof window === 'undefined') return;

    const path = window.location.pathname;
    const isStudentPage = path.includes('ogrenci') || path.includes('j2k5l0p8') || path.includes('j2k5');
    if (isStudentPage) return; // Öğrenci portalının kendi 3 saatlik süresi vardır

    // Öğretmen, admin ve idareci kullanıcıları kendi istekleriyle Çıkış yapmadıkları sürece otomatik oturum kapatılmaz.
    // Yalnızca başka bir sekmede açıkça Çıkış butonuna basıldığında diğer sekmeleri de senkronize et:
    window.addEventListener('storage', (e) => {
        if (e.key === 'klbk_explicit_logout' && e.newValue) {
            const path = (window.location.pathname || '').toLowerCase();
            const isStudentPage = path.includes('ogrenci.html') || path.includes('j2k5l0p8') || path.includes('act_ogrenci') || path.includes('oeovvb');
            if (!isStudentPage && !path.endsWith('enter.html')) {
                window.location.href = '/enter.html?logout=true';
            }
        }
    });
})();
