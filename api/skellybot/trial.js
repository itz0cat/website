const { BANNED_IPS } = require('../_lib');

function catcoreBaseUrl() {
  const raw = process.env.CATCORE_API_URL || 'https://catcore-backend.onrender.com/api/v1/admin';
  return raw.replace(/\/admin\/?$/, '').replace(/\/$/, '');
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed.' });
  }

  const forwarded = String(req.headers['x-forwarded-for'] || '');
  const clientIp = (forwarded.split(',')[0] || req.headers['x-real-ip'] || '127.0.0.1').trim();
  if (BANNED_IPS.has(clientIp)) {
    return res.status(403).json({ success: false, error: 'Access denied: IP blacklisted.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  try {
    const r = await fetch(`${catcoreBaseUrl()}/skellybot/trial`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': clientIp,
      },
      body: JSON.stringify({
        hwid: body.hwid || body.deviceId,
        deviceInfo: body.deviceInfo || {},
        appVersion: body.appVersion || '1.0.0',
      }),
    });
    const data = await r.json().catch(() => ({}));
    return res.status(r.status).json(data);
  } catch (err) {
    return res.status(502).json({ success: false, error: 'Trial server unreachable.' });
  }
};
