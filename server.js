import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const KEYS_PATH = path.join(__dirname, 'keys.json');

// Buraya kendi çalışan Kick endpoint adresini yaz
const KICK_API_URL = 'https://SENIN_KICK_WORKER_ADRESIN/?uid=';

app.use(express.json());
app.use(express.static(__dirname));

function getValidKeys() {
  try {
    if (!fs.existsSync(KEYS_PATH)) return [];
    const raw = fs.readFileSync(KEYS_PATH, 'utf8').replace(/^\uFEFF/, '');
    const parsed = JSON.parse(raw);

    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.keys)
        ? parsed.keys
        : [];

    return list
      .filter(item => item && typeof item === 'object' && item.active !== false && item.key)
      .map(item => String(item.key).trim())
      .filter(Boolean);
  } catch (err) {
    console.error('keys.json okuma hatası:', err);
    return [];
  }
}

function isKeyValid(key) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return false;
  return getValidKeys().includes(cleanKey);
}

app.post('/api/auth/verify', (req, res) => {
  const { key } = req.body || {};
  if (!isKeyValid(key)) {
    return res.status(401).json({ ok: false, message: 'Geçersiz key.' });
  }
  return res.json({ ok: true });
});

function checkApiKey(req, res, next) {
  const apiKey = req.header('x-api-key');
  if (!isKeyValid(apiKey)) {
    return res.status(401).json({ ok: false, message: 'Yetkisiz erişim.' });
  }
  next();
}

app.get('/api/bandev/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    const targetUrl = `https://bandev2.xeon-eb0.workers.dev/bandev?uid=${uid}`;

    const apiRes = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0'
      }
    });

    const rawText = await apiRes.text();
    let parsedData;
    try {
      parsedData = JSON.parse(rawText);
    } catch {
      parsedData = rawText;
    }

    if (!apiRes.ok) {
      return res.status(apiRes.status).json({
        ok: false,
        status: apiRes.status,
        data: parsedData
      });
    }

    return res.json({
      ok: true,
      status: apiRes.status,
      data: parsedData
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      message: err?.message || 'Sunucu hatası'
    });
  }
});

app.get('/api/kick/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) {
      return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    }

    if (KICK_API_URL.includes('SENIN_KICK_WORKER_ADRESIN')) {
      return res.status(500).json({
        ok: false,
        message: 'server.js içinde KICK_API_URL tanımlanmamış.'
      });
    }

    const targetUrl = `${KICK_API_URL}${uid}`;

    const apiRes = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0'
      }
    });

    const rawText = await apiRes.text();
    let parsedData;
    try {
      parsedData = JSON.parse(rawText);
    } catch {
      parsedData = rawText;
    }

    if (!apiRes.ok) {
      return res.status(apiRes.status).json({
        ok: false,
        status: apiRes.status,
        data: parsedData
      });
    }

    return res.json({
      ok: true,
      status: apiRes.status,
      data: parsedData
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      message: err?.message || 'Sunucu hatası'
    });
  }
});

app.get('/api/sendnotif', checkApiKey, async (req, res) => {
  try {
    const uid = String(req.query.uid || '').trim();
    const text = String(req.query.text || '').trim();

    if (!uid || !text) {
      return res.status(400).json({
        ok: false,
        message: 'UID ve mesaj metni zorunludur.'
      });
    }

    const params = new URLSearchParams({ uid, text });
    const targetUrl = `https://sendnotif.xeon-eb0.workers.dev/?${params.toString()}`;

    const apiRes = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'User-Agent': 'Mozilla/5.0'
      }
    });

    const rawText = await apiRes.text();
    let parsedData;
    try {
      parsedData = JSON.parse(rawText);
    } catch {
      parsedData = rawText;
    }

    if (!apiRes.ok) {
      return res.status(apiRes.status).json({
        ok: false,
        status: apiRes.status,
        data: parsedData
      });
    }

    return res.json({
      ok: true,
      status: apiRes.status,
      data: parsedData
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      message: err?.message || 'Sunucu hatası'
    });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Panel çalışıyor: http://localhost:${PORT}`);
});
