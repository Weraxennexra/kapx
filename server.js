import fs from 'fs';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const KEYS_PATH = path.join(__dirname, 'keys.json');

app.use(express.json());
app.use(express.static(__dirname));

function getValidKeys() {
  try {
    if (!fs.existsSync(KEYS_PATH)) return [];
    const raw = fs.readFileSync(KEYS_PATH, 'utf8');
    const parsed = JSON.parse(raw);

    if (Array.isArray(parsed)) {
      return parsed.map(k => String(k).trim()).filter(Boolean);
    }
    if (parsed && Array.isArray(parsed.keys)) {
      return parsed.keys.map(k => String(k).trim()).filter(Boolean);
    }
    if (parsed && typeof parsed === 'object') {
      return Object.entries(parsed)
        .filter(([, v]) => Boolean(v))
        .map(([k]) => String(k).trim());
    }
    return [];
  } catch {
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

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Panel çalışıyor: http://localhost:${PORT}`);
});
