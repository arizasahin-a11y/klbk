// Vercel Serverless Function: Google Apps Script Drive Proxy (CORS & 302 Redirect Bypass)
export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }
    if (req.method !== 'POST') {
        return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    try {
        let body = req.body;
        if (typeof body === 'string') {
            body = JSON.parse(body);
        }
        const { gasUrl, payload } = body || {};

        if (!gasUrl || typeof gasUrl !== 'string') {
            return res.status(400).json({ ok: false, error: 'Apps Script URL eksik.' });
        }

        const cleanUrl = gasUrl.trim();
        if (!cleanUrl.startsWith('https://script.google.com/macros/') &&
            !cleanUrl.startsWith('https://script.googleusercontent.com/')) {
            return res.status(400).json({ ok: false, error: 'Geçersiz Google Apps Script URL adresi.' });
        }

        const gasRes = await fetch(cleanUrl, {
            method: 'POST',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload || {})
        });

        const text = await gasRes.text();
        let data;
        try {
            data = JSON.parse(text);
        } catch (parseErr) {
            if (text && (text.includes('accounts.google.com') || text.includes('ServiceLogin'))) {
                return res.status(200).json({
                    ok: false,
                    error: 'Apps Script oturum sayfasına yönlendirdi. Dağıtım ayarında "Erişimi olan kullanıcılar: Herkes" seçilip yeni dağıtım olarak yayınlanmalıdır.'
                });
            }
            return res.status(200).json({
                ok: false,
                error: 'Apps Script geçersiz yanıt döndü (HTTP ' + gasRes.status + '). Lütfen en son kodu Yeni Dağıtım ile yayınlayın.'
            });
        }

        return res.status(200).json(data);
    } catch (err) {
        return res.status(500).json({
            ok: false,
            error: 'Sunucu proxy hatası: ' + (err && err.message ? err.message : String(err))
        });
    }
}
