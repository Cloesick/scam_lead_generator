(function () {
  const runtimeCfg = (typeof window !== 'undefined' && window.__CLAIM_CONFIG__) ? window.__CLAIM_CONFIG__ : {};

  function isLocalHost() {
    const h = String(window.location && window.location.hostname ? window.location.hostname : '').toLowerCase();
    return h === 'localhost' || h === '127.0.0.1';
  }

  function defaultLeadEndpoint() {
    return '/api/lead';
  }

  const CONFIG = {
    claimType: runtimeCfg.claimType || 'unknown',
    leadWebhookUrl: runtimeCfg.leadWebhookUrl || defaultLeadEndpoint(),
    requiredFields: Array.isArray(runtimeCfg.requiredFields) ? runtimeCfg.requiredFields : [],
    pageKey: runtimeCfg.pageKey || 'claim_funnel',
  };

  function getQueryParams() {
    const params = new URLSearchParams(window.location.search);
    return {
      utm_source: params.get('utm_source') || '',
      utm_medium: params.get('utm_medium') || '',
      utm_campaign: params.get('utm_campaign') || '',
      utm_content: params.get('utm_content') || '',
      utm_term: params.get('utm_term') || '',
    };
  }

  function setHiddenInputs(utms) {
    const map = {
      utmSource: 'utm_source',
      utmMedium: 'utm_medium',
      utmCampaign: 'utm_campaign',
      utmContent: 'utm_content',
      utmTerm: 'utm_term',
    };

    Object.entries(map).forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (el) el.value = utms[key] || '';
    });

    const claimType = document.getElementById('claimType');
    if (claimType) claimType.value = CONFIG.claimType;
  }

  function buildHubRedirectUrl(mode) {
    const utms = getQueryParams();
    const params = new URLSearchParams();

    params.set('submitted', '1');
    params.set('claim', CONFIG.claimType);
    params.set('mode', mode || '');

    Object.entries(utms).forEach(([k, v]) => {
      if (v) params.set(k, v);
    });

    return `/landing/?${params.toString()}`;
  }

  async function postLead(payload) {
    if (isLocalHost()) {
      return { ok: true, mode: 'disabled' };
    }

    if (!CONFIG.leadWebhookUrl) {
      return { ok: true, mode: 'disabled' };
    }

    const res = await fetch(CONFIG.leadWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Lead webhook error (${res.status}): ${text || 'unknown'}`);
    }

    return { ok: true, mode: 'webhook' };
  }

  function setStatus(el, message, kind) {
    el.textContent = message || '';
    el.classList.remove('form__status--error', 'form__status--success');
    if (kind === 'error') el.classList.add('form__status--error');
    if (kind === 'success') el.classList.add('form__status--success');
  }

  function getFieldValue(form, name) {
    const el = form.elements[name];
    if (!el) return '';
    return String(el.value || '').trim();
  }

  function updateProgress(form) {
    const pctEl = document.getElementById('progressPct');
    const fillEl = document.getElementById('progressFill');
    const barEl = document.getElementById('progressBar');

    if (!form || !pctEl || !fillEl || !barEl) return;

    const required = CONFIG.requiredFields;
    if (!required.length) return;

    const filled = required.reduce((acc, name) => acc + (getFieldValue(form, name) ? 1 : 0), 0);
    const pct = Math.round((filled / required.length) * 100);

    pctEl.textContent = `${pct}%`;
    fillEl.style.width = `${pct}%`;
    barEl.setAttribute('aria-valuenow', String(pct));
  }

  function validate(form) {
    const missing = CONFIG.requiredFields.filter((name) => !getFieldValue(form, name));
    if (missing.length) {
      return { ok: false, message: 'Please complete all required fields.' };
    }

    if (!isLocalHost() && CONFIG.leadWebhookUrl) {
      const token = getFieldValue(form, 'cf-turnstile-response');
      if (!token) {
        return { ok: false, message: 'Please complete the bot verification step.' };
      }
    }

    return { ok: true };
  }

  function serialize(form) {
    const data = {};
    Array.from(form.elements).forEach((el) => {
      if (!el || !el.name) return;
      if (el.type === 'checkbox') {
        data[el.name] = Boolean(el.checked);
        return;
      }
      data[el.name] = String(el.value || '').trim();
    });

    data.claim_type = CONFIG.claimType;
    data.page = CONFIG.pageKey;
    data.created_at = new Date().toISOString();

    return data;
  }

  async function fetchPublicConfig() {
    const res = await fetch('/api/public-config', {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
    });
    if (!res.ok) throw new Error('public-config unavailable');
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') throw new Error('public-config invalid');
    return data;
  }

  function loadTurnstileScript() {
    if (typeof window !== 'undefined' && window.turnstile && typeof window.turnstile.render === 'function') {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-turnstile="1"]');
      if (existing) {
        existing.addEventListener('load', () => resolve());
        existing.addEventListener('error', () => reject(new Error('turnstile script failed')));
        return;
      }

      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.defer = true;
      s.setAttribute('data-turnstile', '1');
      s.addEventListener('load', () => resolve());
      s.addEventListener('error', () => reject(new Error('turnstile script failed')));
      document.head.appendChild(s);
    });
  }

  async function initTurnstile(form, statusEl) {
    if (isLocalHost() || !CONFIG.leadWebhookUrl) return;

    const submitBtn = form.querySelector('[type="submit"]');
    try {
      const cfg = await fetchPublicConfig();
      const siteKey = typeof cfg.turnstileSiteKey === 'string' ? cfg.turnstileSiteKey.trim() : '';
      if (!siteKey) throw new Error('missing turnstile site key');

      await loadTurnstileScript();

      const container = document.createElement('div');
      container.id = 'turnstile';

      if (submitBtn && submitBtn.parentNode) {
        submitBtn.parentNode.insertBefore(container, submitBtn);
      } else {
        form.appendChild(container);
      }

      if (!window.turnstile || typeof window.turnstile.render !== 'function') {
        throw new Error('turnstile render missing');
      }

      window.turnstile.render(container, {
        sitekey: siteKey,
      });
    } catch (_e) {
      setStatus(statusEl, 'Bot protection is not available right now. Please try again later.', 'error');
      if (submitBtn) submitBtn.disabled = true;
    }
  }

  function init() {
    const form = document.getElementById('claimForm');
    const statusEl = document.getElementById('formStatus');
    const submitBtn = form ? form.querySelector('[type="submit"]') : null;

    if (!form || !statusEl) return;

    setHiddenInputs(getQueryParams());
    updateProgress(form);

    initTurnstile(form, statusEl);

    ['input', 'change', 'blur'].forEach((evt) => {
      form.addEventListener(evt, () => updateProgress(form), true);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      setStatus(statusEl, '', '');

      const v = validate(form);
      if (!v.ok) {
        setStatus(statusEl, v.message, 'error');
        return;
      }

      const payload = serialize(form);

      try {
        if (submitBtn) submitBtn.disabled = true;

        const result = await postLead(payload);
        const mode = result && result.mode ? result.mode : '';
        const message = mode === 'disabled'
          ? 'Submitted (demo mode). If qualified, you will be contacted soon. Redirecting…'
          : 'Submitted. If qualified, you will be contacted soon. Redirecting…';

        setStatus(statusEl, message, 'success');
        const redirectUrl = buildHubRedirectUrl(mode);

        setTimeout(() => {
          window.location.assign(redirectUrl);
        }, 2200);
      } catch (err) {
        setStatus(statusEl, err && err.message ? err.message : 'Submission failed.', 'error');
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
