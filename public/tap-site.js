/* 1tap site overlay: applies the edits saved in the admin page and sends the contact form to /api/contact.
   It only uses the page's public hooks: window.oneTap {T, setLang, lang}, section ids, data-i keys,
   data-soc links and the 'onetap:contact' event. If the API is unreachable the page stays as designed. */
(() => {
  const LANGS = ['en', 'hy', 'ru'];
  // Default "message received" text now that the form really sends.
  const SENT = {
    en: 'Thank you! We received your message and will contact you soon.',
    hy: 'Շնորհակալություն։ Մենք ստացանք ձեր հաղորդագրությունը և շուտով կկապվենք ձեզ հետ։',
    ru: 'Спасибо! Мы получили ваше сообщение и скоро с вами свяжемся.',
  };
  const FAIL = {
    en: 'Sorry, the message could not be sent. Please try again or write to us directly.',
    hy: 'Ներողություն, հաղորդագրությունը չուղարկվեց։ Փորձեք կրկին կամ գրեք մեզ անմիջապես։',
    ru: 'К сожалению, сообщение не отправлено. Попробуйте ещё раз или напишите нам напрямую.',
  };
  const main = document.querySelector('main');
  const BUILTIN = [...main.children].filter((el) => el.id).map((el) => el.id);
  const builtinEls = Object.fromEntries(BUILTIN.map((id) => [id, document.getElementById(id)]));
  const origSrc = new Map(); // img element -> original file name
  document.querySelectorAll('img[src]').forEach((img) => origSrc.set(img, img.getAttribute('src')));

  const tap = () => window.oneTap;
  const lang = () => (tap() && tap().lang) || document.documentElement.lang || 'en';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^(https:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(String(u || '').trim()) ? String(u).trim() : '');
  const imgUrl = (u) => (/^(https:\/\/|\/api\/media\?id=)/.test(u || '') || /^[\w.-]+\.(jpe?g|png|webp|gif|svg)$/i.test(u || '') ? u : '');

  let C = {};
  const base = {}; // original T values, so removing an edit restores the design text
  function applyText() {
    const t = tap(); if (!t) return;
    for (const l of LANGS) {
      if (!t.T[l]) continue;
      base[l] = base[l] || { ...t.T[l] };
      Object.assign(t.T[l], base[l], { f_ok: SENT[l] }, (C.text && C.text[l]) || {});
    }
  }

  function customHtml(id, s) {
    const L = lang(), pick = (o) => (o && (o[L] || o.en)) || '';
    const style = s.style === 'dk' ? 'band dk' : s.style === 'lt' ? 'band lt' : 'wrap tap-plain';
    const img = imgUrl(s.img);
    const btn = safeUrl(s.btnUrl) && pick(s.btnText);
    const inner =
      (pick(s.label) ? `<span class="lbl">${esc(pick(s.label))}</span>` : '') +
      (pick(s.title) ? `<h2>${esc(pick(s.title))}</h2>` : '') +
      (pick(s.body) ? `<p class="b">${esc(pick(s.body)).replace(/\n/g, '<br>')}</p>` : '') +
      (btn ? `<p style="margin-top:28px"><a class="btn" href="${esc(safeUrl(s.btnUrl))}"${/^https:/.test(s.btnUrl) ? ' target="_blank" rel="noopener"' : ''}>${esc(btn)}</a></p>` : '') +
      (img ? `<div class="ph fit big"><img src="${esc(img)}" alt="${esc(pick(s.title))}" style="width:100%;height:100%;object-fit:cover"></div>` : '');
    return s.style === 'dk' || s.style === 'lt' ? `<div class="wrap">${inner}</div>` : inner;
  }

  function applySections() {
    const custom = C.custom || {};
    const hidden = new Set(C.hidden || []);
    // Build/update custom section elements.
    for (const [id, s] of Object.entries(custom)) {
      let el = document.getElementById(id);
      if (!el) { el = document.createElement('section'); el.id = id; el.dataset.tapCustom = '1'; }
      el.className = s.style === 'dk' ? 'band dk' : s.style === 'lt' ? 'band lt' : 'wrap tap-plain';
      el.style.textAlign = 'center';
      el.innerHTML = customHtml(id, s);
      builtinEls[id] = el;
    }
    // Remove custom sections that were deleted.
    document.querySelectorAll('[data-tap-custom]').forEach((el) => { if (!custom[el.id]) { el.remove(); delete builtinEls[el.id]; } });
    // Order: saved order first, then anything new (built-in ids the designer added later, new customs).
    const order = (C.order || []).filter((id) => builtinEls[id]);
    for (const id of [...BUILTIN, ...Object.keys(custom)]) if (!order.includes(id)) order.push(id);
    const last = builtinEls[BUILTIN[BUILTIN.length - 1]];
    const anchor = last ? last.nextSibling : null;
    for (const id of order) main.insertBefore(builtinEls[id], anchor);
    for (const id of order) builtinEls[id].hidden = hidden.has(id);
    // Menu: hide links to hidden sections, add links for custom sections marked "show in menu".
    const navl = document.getElementById('navl');
    document.querySelectorAll('a[href^="#"]').forEach((a) => {
      const id = a.getAttribute('href').slice(1);
      if (builtinEls[id]) a.closest('li') && a.closest('#navl') ? (a.closest('li').hidden = hidden.has(id)) : (a.hidden = hidden.has(id));
    });
    if (navl) {
      navl.querySelectorAll('[data-tap-nav]').forEach((li) => li.remove());
      const L = lang();
      for (const id of order) {
        const s = custom[id];
        if (!s || !s.nav || hidden.has(id)) continue;
        const li = document.createElement('li'); li.dataset.tapNav = '1';
        const a = document.createElement('a'); a.href = '#' + id;
        a.textContent = (s.navLabel && (s.navLabel[L] || s.navLabel.en)) || (s.title && (s.title[L] || s.title.en)) || '';
        li.appendChild(a);
        const contactLi = navl.querySelector('a[href="#contact"]');
        navl.insertBefore(li, contactLi ? contactLi.closest('li') : null);
      }
    }
  }

  function applyImages() {
    const imgs = C.images || {};
    origSrc.forEach((file, img) => {
      const u = imgUrl(imgs[file]);
      img.setAttribute('src', u || file);
      if (u) img.parentElement && img.parentElement.classList.remove('miss');
    });
  }

  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    fb: '<path d="M14.5 8H16V4.5h-2.5A3.5 3.5 0 0 0 10 8v2.5H8V14h2v6.5h3.5V14H16l.5-3.5h-3V8.5a.5.5 0 0 1 .5-.5z"/>',
    tg: '<path d="M21 4 3 11.2l6 2.3L18 7l-7 8 6.5 5L21 4z"/>',
    tt: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.5 2.5 2.2 4 5 4.2"/>',
    yt: '<rect x="3" y="6" width="18" height="12" rx="4"/><path d="m10.5 9.5 4 2.5-4 2.5z"/>',
    x: '<path d="M5 4l14 16M19 4 5 20"/>',
    vb: '<path d="M5 4.5c0-.8.7-1.5 1.5-1.5h1.8l1.5 4-2 1.3a10 10 0 0 0 5.4 5.4l1.3-2 4 1.5v1.8c0 .8-.7 1.5-1.5 1.5A13 13 0 0 1 5 4.5z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  };
  const linkOk = (u) => safeUrl(u) || (/^viber:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

  function applySocial() {
    const s = C.social || {};
    document.querySelectorAll('[data-soc]').forEach((a) => {
      const u = safeUrl(s[a.dataset.soc]);
      if (u) { a.href = u; a.target = '_blank'; a.rel = 'noopener'; }
    });
    // Extra networks added in the admin: a pill in the contact section and a link in the footer.
    document.querySelectorAll('[data-soc-extra]').forEach((n) => n.remove());
    const extra = (Array.isArray(s.extra) ? s.extra : []).filter((it) => it && linkOk(it.url));
    const pills = document.querySelector('.socs'), foot = document.querySelector('footer .fl');
    extra.forEach((it) => {
      const u = linkOk(it.url), name = String(it.name || '').trim() || 'Link', icon = ICONS[it.type] || ICONS.link;
      const attrs = `href="${esc(u)}" target="_blank" rel="noopener" data-soc-extra`;
      if (pills) pills.insertAdjacentHTML('beforeend', `<a class="soc" ${attrs} aria-label="${esc(name)}">${svg(icon)}<span>${esc(name)}</span></a>`);
      if (foot) foot.insertAdjacentHTML('beforeend', `<a ${attrs}>${esc(name)}</a>`);
    });
  }

  function applyAll() {
    applyText(); applySections(); applyImages(); applySocial();
    if (tap()) tap().setLang(lang());
  }

  // Re-render custom sections when the language changes.
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#langs button')) setTimeout(applySections, 0);
  });

  // Contact form → API.
  document.addEventListener('onetap:contact', async (e) => {
    const fs = document.getElementById('fs');
    try {
      const r = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...e.detail, lang: lang() }),
      });
      if (!r.ok) throw new Error(r.status);
    } catch (err) {
      if (fs) fs.textContent = FAIL[lang()] || FAIL.en;
    }
  });

  // Preview mode: the admin sends a draft with postMessage so you can see changes before saving.
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'tap-preview') return;
    C = e.data.content || {}; applyAll();
  });
  const preview = new URLSearchParams(location.search).has('tap-preview');

  applyText();
  if (tap()) tap().setLang(lang());
  if (!preview) {
    fetch('/api/content', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((c) => { C = c || {}; applyAll(); })
      .catch(() => {});
  } else if (window.parent !== window) {
    window.parent.postMessage({ type: 'tap-preview-ready' }, location.origin);
  }
})();
