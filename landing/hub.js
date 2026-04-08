(function () {
  function norm(s) {
    return String(s || '').toLowerCase().trim();
  }

  function getUtmQuery() {
    const params = new URLSearchParams(window.location.search);
    const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
    const out = new URLSearchParams();
    keys.forEach((k) => {
      const v = params.get(k);
      if (v) out.set(k, v);
    });
    const qs = out.toString();
    return qs ? `?${qs}` : '';
  }

  function withQueryBeforeHash(href, query) {
    if (!query) return href;
    const h = String(href || '');
    const [base, hash] = h.split('#');
    if (!base) return href;

    const joiner = base.includes('?') ? '&' : '?';
    const q = query.startsWith('?') ? query.slice(1) : query;
    const next = `${base}${joiner}${q}`;
    return hash ? `${next}#${hash}` : next;
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else node.setAttribute(k, String(v));
      });
    }
    (children || []).forEach((c) => node.appendChild(c));
    return node;
  }

  function buildCard(claim, utmQuery) {
    const badgeText = claim.status === 'live' ? 'Live' : 'Coming soon';
    const badgeClass = claim.status === 'live' ? 'card__badge' : 'card__badge card__badge--soon';

    const anchorAttrs = {
      class: claim.status === 'live' ? 'card' : 'card card--disabled',
      href: claim.status === 'live' ? withQueryBeforeHash(claim.href, utmQuery) : '#',
      'aria-disabled': claim.status === 'live' ? 'false' : 'true',
      'data-keywords': claim.keywords || '',
      'data-claim-id': claim.id || ''
    };

    const card = el('a', anchorAttrs, [
      el('div', { class: badgeClass, text: badgeText }),
      el('div', { class: 'card__title', text: claim.title || '' }),
      el('div', { class: 'card__desc', text: claim.description || '' }),
      el('div', { class: 'card__cta', text: claim.status === 'live' ? 'Start assessment' : 'Not available' })
    ]);

    if (claim.status !== 'live') {
      card.addEventListener('click', (e) => e.preventDefault());
    }

    return card;
  }

  function renderCards(registry, utmQuery) {
    const container = document.getElementById('claim-cards');
    if (!container) return;

    container.innerHTML = '';
    registry.forEach((claim) => {
      container.appendChild(buildCard(claim, utmQuery));
    });
  }

  function attachSearch(registry, utmQuery, selectedClaimId, submitted) {
    const input = document.getElementById('claim-search');
    const form = document.querySelector('.claim-search');
    if (!input || !form) return;

    function applyFilter(value) {
      const q = norm(value);
      const cards = Array.from(document.querySelectorAll('#claim-cards .card'));

      cards.forEach((card) => {
        const keywords = norm(card.getAttribute('data-keywords'));
        const title = norm(card.querySelector('.card__title')?.textContent);
        const desc = norm(card.querySelector('.card__desc')?.textContent);
        const hit = !q || keywords.includes(q) || title.includes(q) || desc.includes(q);
        card.style.display = hit ? '' : 'none';
      });
    }

    function applyClaimSelection(claimId) {
      if (!claimId) return false;
      const cards = Array.from(document.querySelectorAll('#claim-cards .card'));
      let found = false;
      let selectedCard = null;

      cards.forEach((card) => {
        const id = card.getAttribute('data-claim-id') || '';
        const hit = id === claimId;
        card.classList.toggle('card--selected', hit);
        if (hit) {
          found = true;
          selectedCard = card;
        }
      });

      if (!found) return false;

      // For campaign deep-links, focus the selected claim by hiding others.
      // For post-submit redirects, keep all visible and only highlight the selected claim.
      const hideOthers = !submitted;
      if (hideOthers) {
        cards.forEach((card) => {
          const id = card.getAttribute('data-claim-id') || '';
          card.style.display = id === claimId ? '' : 'none';
        });
      } else {
        cards.forEach((card) => {
          card.style.display = '';
        });
      }

      if (selectedCard) {
        selectedCard.scrollIntoView({ block: 'nearest' });
      }
      return found;
    }

    input.addEventListener('input', (e) => applyFilter(e.target.value));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      applyFilter(input.value);
    });

    const selected = selectedClaimId ? registry.find((c) => c.id === selectedClaimId && c.status === 'live') : null;
    const live = selected || registry.find((c) => c.status === 'live');
    const primary = document.getElementById('primaryCta');
    if (primary && live && live.href) {
      primary.setAttribute('href', withQueryBeforeHash(live.href, utmQuery));
      primary.textContent = 'Start an assessment';
    }

    if (selectedClaimId && applyClaimSelection(selectedClaimId)) {
      const categories = document.getElementById('categories');
      if (categories) categories.scrollIntoView({ block: 'start' });
    }
  }

  function init() {
    const registry = Array.isArray(window.__CLAIMS_REGISTRY__) ? window.__CLAIMS_REGISTRY__ : [];
    const params = new URLSearchParams(window.location.search);
    const submitted = params.get('submitted') === '1';
    const selectedClaimId = params.get('claim') || '';
    const submitMode = params.get('mode') || '';
    const utmQuery = getUtmQuery();

    const notice = document.getElementById('submissionNotice');
    if (notice && submitted) {
      const selected = selectedClaimId ? registry.find((c) => c.id === selectedClaimId) : null;
      const claimLabel = selected && selected.title ? ` for “${selected.title}”` : '';
      const baseMsg = submitMode === 'webhook'
        ? `Your information has been saved${claimLabel}. If qualified, you will be contacted soon.`
        : `Your information has been received${claimLabel}. If qualified, you will be contacted soon.`;

      // Be truthful: if collection is disabled, do not claim server-side save.
      const suffix = submitMode === 'disabled'
        ? ' (Demo mode: no data was sent to a server.)'
        : '';

      notice.textContent = `${baseMsg}${suffix}`;
      notice.hidden = false;
    }

    renderCards(registry, utmQuery);
    attachSearch(registry, utmQuery, selectedClaimId, submitted);

    if (selectedClaimId) {
      // Apply after cards exist.
      const categories = document.getElementById('categories');
      if (categories) categories.scrollIntoView({ block: 'start' });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
