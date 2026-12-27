const crypto = require('crypto');

function adminBaseUrl() {
  return (process.env.CATCORE_API_URL || 'https://catcore-backend.onrender.com/api/v1/admin').replace(/\/$/, '');
}

function skellybotBaseUrl() {
  return adminBaseUrl().replace(/\/admin$/, '/skellybot');
}

function isAuthorized(req) {
  const expected = process.env.SKELLYBOT_ADMIN_SECRET || process.env.CATCORE_ADMIN_TOKEN || '';
  const provided = String(req.headers['x-admin-secret'] || '');
  if (!expected || !provided) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function callCatCore(baseUrl, path, method = 'GET', body) {
  const r = await fetch(baseUrl + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Admin-Secret': process.env.CATCORE_ADMIN_TOKEN || '',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, ok: r.ok, data };
}

function callAdmin(path, method = 'GET', body) {
  return callCatCore(adminBaseUrl(), path, method, body);
}

function callSkellybot(path, method = 'GET', body) {
  return callCatCore(skellybotBaseUrl(), path, method, body);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Secret');
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (!isAuthorized(req)) {
    return res.status(401).json({ success: false, error: 'Unauthorized: invalid admin secret.' });
  }

  if (req.method === 'GET') {
    const out = await callAdmin('/keys', 'GET');
    if (!out.ok) return res.status(out.status).json(out.data);
    const allKeys = out.data.keys || {};
    const filtered = {};
    for (const [k, v] of Object.entries(allKeys)) {
      const prods = Array.isArray(v.products) ? v.products : [];
      if (prods.includes('SKELLYBOT') || prods.includes('ALL')) {
        filtered[k] = v;
      }
    }
    return res.status(200).json({
      success: true,
      keys: filtered,
      totalAllProducts: Object.keys(allKeys).length,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const action = String(body.action || '').trim();

  if (action === 'create') {
    const products = Array.isArray(body.products) && body.products.length ? body.products : ['SKELLYBOT'];
    const out = await callAdmin('/create-key', 'POST', {
      tier: String(body.tier || 'STANDARD').toUpperCase(),
      products,
      owner: String(body.owner || 'Customer').trim(),
      discordId: body.discordId ? String(body.discordId).trim() : null,
      durationDays: Number(body.durationDays) || 30,
      maxDevices: Number(body.maxDevices) || 1,
    });
    return res.status(out.status).json(out.data);
  }

  if (action === 'toggle') {
    const out = await callAdmin('/toggle-key-status', 'POST', { key: body.key });
    return res.status(out.status).json(out.data);
  }

  if (action === 'reset') {
    const out = await callAdmin('/reset-key', 'POST', { key: body.key });
    return res.status(out.status).json(out.data);
  }

  if (action === 'delete') {
    const out = await callAdmin('/delete-key', 'POST', { key: body.key });
    return res.status(out.status).json(out.data);
  }

  if (action === 'burn') {
    const out = await callAdmin('/burn-key', 'POST', { key: body.key });
    return res.status(out.status).json(out.data);
  }

  if (action === 'killswitch') {
    const out = await callAdmin('/skellybot/killswitch', 'POST', { enabled: body.enabled });
    return res.status(out.status).json(out.data);
  }

  if (action === 'set-trial-hours') {
    const out = await callAdmin('/skellybot/trial-hours', 'POST', { hours: body.hours });
    return res.status(out.status).json(out.data);
  }

  if (action === 'force-update') {
    const out = await callAdmin('/skellybot/force-update', 'POST', {
      enabled: body.enabled,
      minVersion: body.minVersion,
      downloadUrl: body.downloadUrl,
      message: body.message,
    });
    return res.status(out.status).json(out.data);
  }

  if (action === 'get-force-update') {
    const out = await callAdmin('/skellybot/force-update', 'GET');
    return res.status(out.status).json(out.data);
  }

  if (action === 'get-remote-config') {
    const out = await callAdmin('/skellybot/remote-config', 'GET');
    return res.status(out.status).json(out.data);
  }

  if (action === 'remote-config') {
    const out = await callAdmin('/skellybot/remote-config', 'POST', {
      defaults: body.defaults,
      goldFeatures: body.goldFeatures,
      botLimits: body.botLimits,
    });
    return res.status(out.status).json(out.data);
  }

  if (action === 'proxy-nodes') {
    const out = await callSkellybot('/proxy/nodes', 'GET');
    return res.status(out.status).json(out.data);
  }

  if (action === 'proxy-exec') {
    const url = String(body.url || '').trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return res.status(400).json({ success: false, error: 'Valid http(s) target URL is required.' });
    }
    const timeoutMs = Math.min(Math.max(Number(body.timeoutMs) || 20000, 1000), 25000);
    const out = await callSkellybot('/proxy/exec', 'POST', {
      hwid: body.hwid ? String(body.hwid).trim() : undefined,
      method: String(body.method || 'GET').toUpperCase(),
      url,
      headers: body.headers && typeof body.headers === 'object' ? body.headers : {},
      bodyBase64: body.bodyBase64 ? String(body.bodyBase64) : null,
      timeoutMs,
    });
    return res.status(out.status).json(out.data);
  }

  return res.status(400).json({ success: false, error: 'Unknown action.' });
};
