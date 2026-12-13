const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const KEYS_FILE = path.join(__dirname, 'keys.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const APIS = {
    baseinfo: (uid) => `https://baseinfo.freesrv.com/?uid=${uid}`,
    friend: (uid) => `https://friendapi.xeon-eb0.workers.dev/?uid=${uid}`,
    kick: (uid) => `https://kick.xeon-eb0.workers.dev/?uid=${uid}`,
    bandev: (uid) => `https://bandev2.xeon-eb0.workers.dev/bandev?uid=${uid}`
};

function loadValidKeys() {
    try {
        if (!fs.existsSync(KEYS_FILE)) return [];
        const raw = fs.readFileSync(KEYS_FILE, 'utf8');
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) return [];
        return list
            .filter(item => item && item.active !== false && typeof item.key === 'string' && item.key.trim() !== '')
            .map(item => ({
                key: item.key.trim(),
                label: item.label || 'Key'
            }));
    } catch {
        return [];
    }
}

function checkKey(inputKey) {
    if (!inputKey || typeof inputKey !== 'string') return null;
    const clean = inputKey.trim();
    const validKeys = loadValidKeys();
    return validKeys.find(k => k.key === clean) || null;
}

app.post('/api/auth/verify', (req, res) => {
    const { key } = req.body || {};
    const found = checkKey(key);
    if (!found) {
        return res.status(401).json({ ok: false, message: 'Geçersiz veya pasif key.' });
    }
    return res.json({ ok: true, label: found.label });
});

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/api/:tip/:uid', async (req, res) => {
    const apiKey = req.header('x-api-key') || '';
    const foundKey = checkKey(apiKey);

    if (!foundKey) {
        return res.status(401).json({
            ok: false,
            status: 401,
            data: { hata: 'Yetkisiz erişim: Geçerli bir key gerekli.' }
        });
    }

    const { tip, uid } = req.params;
    const urlBuilder = APIS[tip];

    if (!urlBuilder) {
        return res.status(404).json({ ok: false, status: 404, data: { hata: 'Geçersiz API tipi' } });
    }

    const cleanUid = encodeURIComponent(uid.trim());
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const startTime = Date.now();

    try {
        const response = await fetch(urlBuilder(cleanUid), { signal: controller.signal });
        clearTimeout(timeout);

        const elapsedMs = Date.now() - startTime;
        const text = await response.text();

        try {
            return res.json({
                ok: response.ok,
                status: response.status,
                elapsedMs,
                data: JSON.parse(text)
            });
        } catch {
            return res.json({
                ok: response.ok,
                status: response.status,
                elapsedMs,
                data: text
            });
        }
    } catch (err) {
        clearTimeout(timeout);
        return res.status(500).json({
            ok: false,
            status: 500,
            elapsedMs: Date.now() - startTime,
            data: {
                hata: err.name === 'AbortError' ? 'İstek zaman aşımına uğradı (10s)' : err.message
            }
        });
    }
});

app.listen(PORT, () => {
    console.log(`Sunucu çalışıyor: http://localhost:${PORT}`);
});