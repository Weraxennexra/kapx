import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const KEYS_PATH = path.join(__dirname, 'keys.json');

// Çalışan endpoint adresleri
const BASEINFO_API_URL = 'https://baseinfo.freesrv.com/?uid=';
const FRIEND_API_URL = 'https://friendapi.xeon-eb0.workers.dev/?uid=';
const KICK_API_URL = 'https://kick.xeon-eb0.workers.dev/?uid=';
const BANDEV_API_URL = 'https://bandev2.xeon-eb0.workers.dev/bandev?uid=';
const SENDNOTIF_API_URL = 'https://sendnotif.xeon-eb0.workers.dev/';

const MAX_SPAM_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
const MIN_SPAM_MS = 60 * 1000; // 1 dakika
const spamJobs = new Map();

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

async function fetchTarget(targetUrl, timeoutMs = 20000) {
  const apiRes = await fetch(targetUrl, {
    method: 'GET',
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'User-Agent': 'Mozilla/5.0'
    },
    signal: AbortSignal.timeout(timeoutMs)
  });

  const rawText = await apiRes.text();
  let parsedData;
  try {
    parsedData = JSON.parse(rawText);
  } catch {
    parsedData = rawText;
  }

  return {
    ok: apiRes.ok,
    status: apiRes.status,
    data: parsedData
  };
}

async function forwardGet(targetUrl, res) {
  const result = await fetchTarget(targetUrl);
  if (!result.ok) {
    return res.status(result.status).json({
      ok: false,
      status: result.status,
      data: result.data
    });
  }
  return res.json({
    ok: true,
    status: result.status,
    data: result.data
  });
}

function getDurationMs(amount, unit) {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return 0;

  const multipliers = {
    minute: 60 * 1000,
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000
  };
  const unitMs = multipliers[unit] || multipliers.minute;
  return Math.min(n * unitMs, MAX_SPAM_MS);
}

async function executeAction(action, uid, text) {
  const cleanUid = encodeURIComponent(String(uid || '').trim());

  if (action === 'kick') {
    return await fetchTarget(`${KICK_API_URL}${cleanUid}`);
  }
  if (action === 'bandev') {
    return await fetchTarget(`${BANDEV_API_URL}${cleanUid}`);
  }
  if (action === 'sendnotif') {
    const params = new URLSearchParams({
      uid: String(uid).trim(),
      text: String(text).trim()
    });
    return await fetchTarget(`${SENDNOTIF_API_URL}?${params.toString()}`);
  }

  throw new Error('Desteklenmeyen işlem');
}

app.get('/api/baseinfo/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${BASEINFO_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(500).json({ ok: false, message: err?.message || 'Sunucu hatası' });
  }
});

app.get('/api/friend/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${FRIEND_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(500).json({ ok: false, message: err?.message || 'Sunucu hatası' });
  }
});

app.get('/api/kick/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${KICK_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(500).json({ ok: false, message: err?.message || 'Sunucu hatası' });
  }
});

app.get('/api/bandev/:uid', checkApiKey, async (req, res) => {
  try {
    const uid = encodeURIComponent(String(req.params.uid || '').trim());
    if (!uid) return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
    return await forwardGet(`${BANDEV_API_URL}${uid}`, res);
  } catch (err) {
    return res.status(500).json({ ok: false, message: err?.message || 'Sunucu hatası' });
  }
});

app.get('/api/sendnotif', checkApiKey, async (req, res) => {
  try {
    const uid = String(req.query.uid || '').trim();
    const text = String(req.query.text || '').trim();
    if (!uid || !text) {
      return res.status(400).json({ ok: false, message: 'UID ve mesaj metni zorunludur.' });
    }
    const params = new URLSearchParams({ uid, text });
    return await forwardGet(`${SENDNOTIF_API_URL}?${params.toString()}`, res);
  } catch (err) {
    return res.status(500).json({ ok: false, message: err?.message || 'Sunucu hatası' });
  }
});

app.post('/api/spam/start', checkApiKey, async (req, res) => {
  const { action, uid, text, durationValue, durationUnit, intervalSec } = req.body || {};

  if (!['kick', 'bandev', 'sendnotif'].includes(action)) {
    return res.status(400).json({ ok: false, message: 'Bu sekme için spam desteklenmiyor.' });
  }

  const cleanUid = String(uid || '').trim();
  const cleanText = String(text || '').trim();
  if (!cleanUid) {
    return res.status(400).json({ ok: false, message: 'UID zorunludur.' });
  }
  if (action === 'sendnotif' && !cleanText) {
    return res.status(400).json({ ok: false, message: 'Mesaj metni zorunludur.' });
  }

  const totalMs = getDurationMs(durationValue, durationUnit);
  if (totalMs < MIN_SPAM_MS || totalMs > MAX_SPAM_MS) {
    return res.status(400).json({ ok: false, message: 'Süre 1 dakika ile 30 gün arasında olmalıdır.' });
  }

  const stepMs = Math.max(1000, Number(intervalSec || 5) * 1000);
  const jobId = `${action}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const endAt = Date.now() + totalMs;

  const job = {
    id: jobId,
    action,
    uid: cleanUid,
    text: cleanText,
    sentCount: 0,
    errorCount: 0,
    running: true,
    endAt,
    timer: null
  };

  spamJobs.set(jobId, job);

  const tick = async () => {
    if (!job.running || Date.now() >= job.endAt) {
      job.running = false;
      clearTimeout(job.timer);
      return;
    }

    try {
      const result = await executeAction(job.action, job.uid, job.text);
      if (result.ok) job.sentCount += 1;
      else job.errorCount += 1;
    } catch {
      job.errorCount += 1;
    }

    if (job.running && Date.now() < job.endAt) {
      job.timer = setTimeout(tick, stepMs);
    } else {
      job.running = false;
    }
  };

  tick();
  return res.json({
    ok: true,
    jobId,
    endAt,
    totalMs,
    intervalMs: stepMs
  });
});

app.post('/api/spam/stop', checkApiKey, (req, res) => {
  const { jobId } = req.body || {};
  const job = spamJobs.get(jobId);
  if (!job) {
    return res.status(404).json({ ok: false, message: 'Görev bulunamadı.' });
  }
  job.running = false;
  clearTimeout(job.timer);
  return res.json({
    ok: true,
    sentCount: job.sentCount,
    errorCount: job.errorCount
  });
});

app.get('/api/spam/status/:jobId', checkApiKey, (req, res) => {
  const job = spamJobs.get(req.params.jobId);
  if (!job) {
    return res.status(404).json({ ok: false, message: 'Görev bulunamadı.' });
  }
  if (Date.now() >= job.endAt) {
    job.running = false;
  }
  return res.json({
    ok: true,
    running: job.running,
    sentCount: job.sentCount,
    errorCount: job.errorCount,
    remainingMs: Math.max(0, job.endAt - Date.now())
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Panel çalışıyor: http://localhost:${PORT}`);
});
