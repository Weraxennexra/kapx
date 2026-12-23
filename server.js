import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const KEYS_PATH = path.join(__dirname, 'keys.json');

const BASEINFO_API_URL = 'https://baseinfo.freesrv.com/?uid=';
const ONLINE_API_URL = 'https://checkprofile.xeon-eb0.workers.dev/?uid=';
const FRIEND_API_URL = 'https://friendapi.xeon-eb0.workers.dev/?uid=';
const KICK_API_URL = 'https://kick.xeon-eb0.workers.dev/?uid=';
const BANDEV_API_URL = 'https://bandev2.xeon-eb0.workers.dev/bandev?uid=';
const SENDNOTIF_API_URL = 'https://sendnotif.xeon-eb0.workers.dev/?uid=';
const FORCEADD_API_URL = 'https://forceadd.xeon-eb0.workers.dev/forceadd?from=&to=';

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

function buildForceAddUrl(fromUid, toUid) {
  const cleanFrom = encodeURIComponent(String(fromUid).trim());
  const cleanTo = encodeURIComponent(String(toUid).trim());
  return `${FORCEADD_API_URL.replace('from=&to=', `from=${cleanFrom}&to=${cleanTo}`)}`;
}

function parseUpstreamText(rawText) {
  const trimmed = String(rawText ?? '').trim();
  if (!trimmed) return '';
  const normalized = trimmed
    .replace(/:\s*(doğru|dogru)\b/gi, ': true')
    .replace(/:\s*(yanlış|yanlis)\b/gi, ': false');
  try {
    return JSON.parse(normalized);
  } catch {
    return rawText;
  }
}

async function forwardGet(targetUrl, res) {
  const apiRes = await fetch(targetUrl, {
    method: 'GET',
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0'
    },
    signal: AbortSignal.timeout(20000)
  });

  const rawText = await apiRes.text();
  const parsedData = parseUpstreamText(rawText);

  const upstreamOk =
    apiRes.ok &&
    !(parsedData && typeof parsedData === 'object' && (
      parsedData.ok === false ||
      (parsedData.code !== undefined && parsedData.code !== 0) ||
      (parsedData.kod !== undefined && parsedData.kod !== 0)
    ));

  if (!upstreamOk) {
    return res.status(apiRes.ok ? 400 : apiRes.status).json({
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
}

app.get('/api/baseinfo/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${BASEINFO_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('/api/online/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${ONLINE_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('/api/friend/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${FRIEND_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('/api/kick/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${KICK_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('/api/bandev/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${BANDEV_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('/api/sendnotif', checkApiKey, async (req, res) => {
  try {
    const uid = String(req.query.uid || '').trim();
    const text = String(req.query.text || '').trim();
    if (!uid || !text) {
      return res.status(400).json({ ok: false, message: 'UID ve mesaj metni zorunludur.' });
    }
    const targetUrl = `${SENDNOTIF_API_URL}${encodeURIComponent(uid)}&text=${encodeURIComponent(text)}`;
    return await forwardGet(targetUrl, res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('/api/forceadd', checkApiKey, async (req, res) => {
  try {
    const fromUid = String(req.query.from || '').trim();
    const toUid = String(req.query.to || '').trim();
    if (!fromUid || !toUid) {
      return res.status(400).json({ ok: false, message: 'Gönderen (from) ve hedef (to) UID zorunludur.' });
    }
    return await forwardGet(buildForceAddUrl(fromUid, toUid), res);
  } catch (err) {
    return res.status(502).json({ ok: false, message: err?.message || 'Dış servis hatası' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Panel çalışıyor: http://localhost:${PORT}`);
});
