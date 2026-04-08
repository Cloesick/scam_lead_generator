module.exports = async function handler(req, res) {
  try {
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.setHeader('Allow', 'POST');
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
      return;
    }

    if (typeof fetch !== 'function') {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Runtime missing fetch()' }));
      return;
    }

    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const TURNSTILE_SECRET_KEY = process.env.TURNSTILE_SECRET_KEY;

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Server misconfigured' }));
      return;
    }

    if (!TURNSTILE_SECRET_KEY) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Bot protection misconfigured' }));
      return;
    }

    const body = await readJson(req, 64 * 1024);

    if (body && body.__too_large) {
      res.statusCode = 413;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
      return;
    }

    if (body && body.__parse_error) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }));
      return;
    }

    if (!body || typeof body !== 'object') {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Invalid JSON body' }));
      return;
    }

    // Optional honeypot field: if present and non-empty, treat as bot.
    if (typeof body.website === 'string' && body.website.trim()) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const ip = getClientIp(req);
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';

    const turnstileToken = getTurnstileToken(body);
    if (!turnstileToken) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Missing bot verification token' }));
      return;
    }

    const verification = await verifyTurnstile({
      secret: TURNSTILE_SECRET_KEY,
      token: turnstileToken,
      ip,
    });

    if (!verification.ok) {
      res.statusCode = 403;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Bot verification failed' }));
      return;
    }

    const extracted = normalizeLead(body);
    if (!extracted.claim_type) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Missing claim_type' }));
      return;
    }

    // Basic sanity checks to reduce junk.
    if (!extracted.email && !extracted.phone) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Missing contact details' }));
      return;
    }

    const payloadForStorage = stripKeys(body, ['cf-turnstile-response', 'turnstile_token', 'website']);

    const row = {
      claim_type: extracted.claim_type,
      page: extracted.page || null,
      full_name: extracted.full_name || null,
      phone: extracted.phone || null,
      email: extracted.email || null,
      postcode: extracted.postcode || null,
      utm_source: extracted.utm_source || null,
      utm_medium: extracted.utm_medium || null,
      utm_campaign: extracted.utm_campaign || null,
      utm_content: extracted.utm_content || null,
      utm_term: extracted.utm_term || null,
      ip: ip || null,
      user_agent: userAgent || null,
      payload: payloadForStorage,
    };

    const url = `${stripTrailingSlash(SUPABASE_URL)}/rest/v1/leads`;

    const sbRes = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(row),
    });

    if (!sbRes.ok) {
      const text = await sbRes.text().catch(() => '');
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: false, error: 'Supabase insert failed', detail: text.slice(0, 800) }));
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, mode: 'webhook' }));
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: 'Unhandled error' }));
  }
};

function stripTrailingSlash(s) {
  return String(s || '').replace(/\/+$/, '');
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return '';
}

function pick(obj, key) {
  if (!obj || typeof obj !== 'object') return '';
  const v = obj[key];
  return typeof v === 'string' ? v.trim() : '';
}

function stripKeys(obj, keys) {
  if (!obj || typeof obj !== 'object') return {};
  const deny = new Set(Array.isArray(keys) ? keys : []);
  const out = {};
  Object.keys(obj).forEach((k) => {
    if (deny.has(k)) return;
    out[k] = obj[k];
  });
  return out;
}

function getTurnstileToken(body) {
  if (!body || typeof body !== 'object') return '';
  const a = typeof body['cf-turnstile-response'] === 'string' ? body['cf-turnstile-response'].trim() : '';
  const b = typeof body.turnstile_token === 'string' ? body.turnstile_token.trim() : '';
  return a || b;
}

async function verifyTurnstile({ secret, token, ip }) {
  const params = new URLSearchParams();
  params.set('secret', String(secret || ''));
  params.set('response', String(token || ''));
  if (ip) params.set('remoteip', String(ip));

  const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });

  if (!resp.ok) return { ok: false };

  const data = await resp.json().catch(() => null);
  return { ok: Boolean(data && data.success) };
}

function normalizeLead(body) {
  // Two payload shapes exist today:
  // 1) claim-funnel.js serialize(): top-level utm_* fields + claim_type
  // 2) spray-foam app.js: utm nested object + page + submitted_at
  const out = {
    claim_type: pick(body, 'claim_type') || pick(body, 'claimType') || pick(body, 'claim_type'.toUpperCase()),
    page: pick(body, 'page'),
    full_name: pick(body, 'full_name') || pick(body, 'fullName'),
    phone: pick(body, 'phone'),
    email: pick(body, 'email'),
    postcode: pick(body, 'postcode'),
    utm_source: pick(body, 'utm_source'),
    utm_medium: pick(body, 'utm_medium'),
    utm_campaign: pick(body, 'utm_campaign'),
    utm_content: pick(body, 'utm_content'),
    utm_term: pick(body, 'utm_term'),
  };

  const utm = body && typeof body.utm === 'object' ? body.utm : null;
  if (utm) {
    out.utm_source = out.utm_source || pick(utm, 'source') || pick(utm, 'utm_source');
    out.utm_medium = out.utm_medium || pick(utm, 'medium') || pick(utm, 'utm_medium');
    out.utm_campaign = out.utm_campaign || pick(utm, 'campaign') || pick(utm, 'utm_campaign');
    out.utm_content = out.utm_content || pick(utm, 'content') || pick(utm, 'utm_content');
    out.utm_term = out.utm_term || pick(utm, 'term') || pick(utm, 'utm_term');
  }

  // spray-foam uses a fixed page value and no claim_type; we infer it.
  if (!out.claim_type && out.page === 'spray_foam_lp') {
    out.claim_type = 'spray_foam';
  }

  return out;
}

function readJson(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        resolve({ __too_large: true });
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (!raw) return resolve({});
        resolve(JSON.parse(raw));
      } catch (_e) {
        resolve({ __parse_error: true });
      }
    });
    req.on('error', reject);
  });
}
