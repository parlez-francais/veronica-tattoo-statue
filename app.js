'use strict';

(function () {
  const COPY = window.VT_COPY || { en: {}, ka: {} };
  const SLOT_COUNT = 13;
  const STYLE_KEYS = ['blackwork', 'fineline', 'ornamental', 'abstract', 'custom'];
  const MAPS_URL =
    'https://www.google.com/maps/search/?api=1&query=' +
    encodeURIComponent('Veronica Tattoo, Vazha Pshavela VI kvartali, house 2, Tbilisi, Georgia');
  const STUDIO_PHONE = '514110044';
  const STUDIO_EMAIL = 'Shakarishviliveronica09@gmail.com';

  const THEMES = {
    a: {
      key: 'a',
      letter: 'A',
      name: 'Newspaper Grunge',
      heroSlot: 8,
      colors: ['#e7e0cf', '#16130f', '#a12a1c'],
      sub: { en: 'Newsprint, ink and attitude.', ka: 'გაზეთის ქაღალდი, მელანი და ხასიათი.' }
    },
    b: {
      key: 'b',
      letter: 'B',
      name: 'Blackwork Minimal Gallery',
      heroSlot: 10,
      colors: ['#f5f5f2', '#111111', '#8b8b8b'],
      sub: { en: 'Silence, space and line.', ka: 'სიჩუმე, სივრცე და ხაზი.' }
    },
    c: {
      key: 'c',
      letter: 'C',
      name: 'Dark Luxury Gold',
      heroSlot: 4,
      colors: ['#0d0c0a', '#c7a15a', '#f2e7d5'],
      sub: { en: 'Low light, gold leaf, quiet power.', ka: 'ბინდი, ოქრო და მშვიდი ძალა.' }
    },
    d: {
      key: 'd',
      letter: 'D',
      name: 'Neo-Traditional Colour Poster',
      heroSlot: 7,
      colors: ['#f3e4c8', '#e24a2a', '#0e6b66', '#f0ad2d'],
      sub: { en: 'Bold colour, thick lines, loud joy.', ka: 'თამამი ფერი, მკვეთრი ხაზი, ხმამაღალი სიხარული.' }
    },
    e: {
      key: 'e',
      letter: 'E',
      name: 'Brutalist Chrome',
      heroSlot: 1,
      colors: ['#d9dcde', '#0a0a0a', '#c8ff00'],
      sub: { en: 'Raw structure, hard edges, chrome.', ka: 'შიშველი სტრუქტურა, მკვეთრი კიდეები, ქრომი.' }
    }
  };

  let lang = localStorage.getItem('vt_lang') === 'ka' ? 'ka' : 'en';

  const blankBooking = () => ({ date: '', time: '', placement: '', style: '', size: '', notes: '' });

  const state = {
    route: 'home',
    navOpen: false,
    gallery: emptyGallery(),
    me: { customer: null, admin: false },
    reservations: [],
    adminData: null,
    ready: false,
    lang,
    authTab: 'login',
    authDraft: { name: '', email: '' },
    authMsg: null,
    bookingDraft: blankBooking(),
    bookingMsg: null,
    flash: null,
    lightbox: null,
    lastFocusIndex: null,
    adminMsg: null,
    adminDraft: { email: '' },
    pendingBulkFiles: [],
    busy: null,
    adminBusyId: null,
    customerBusyId: null
  };

  // ---------- copy helpers ----------

  function tr(key) {
    const active = COPY[lang] || {};
    if (Object.prototype.hasOwnProperty.call(active, key)) return active[key];
    const fallback = COPY.en || {};
    if (Object.prototype.hasOwnProperty.call(fallback, key)) return fallback[key];
    return null;
  }

  function t(key, vars) {
    let value = tr(key);
    if (value == null) value = key;
    if (vars) {
      value = String(value).replace(/\{(\w+)\}/g, (match, name) =>
        Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match
      );
    }
    return value;
  }

  function errText(err) {
    const code = err && err.code ? err.code : '';
    if (code === 'too_big_image') return t('admin.uploadTooBig');
    const message = tr('errors.' + code);
    return message || t('errors.generic');
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => {
      switch (ch) {
        case '&': return '&amp;';
        case '<': return '&lt;';
        case '>': return '&gt;';
        case '"': return '&quot;';
        default: return '&#39;';
      }
    });
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  // ---------- data helpers ----------

  function emptyGallery() {
    return Array.from({ length: SLOT_COUNT }, (_, index) => ({
      slot: index + 1,
      exists: false,
      src: `/images/t${index + 1}.jpg`
    }));
  }

  function galleryEntry(slot) {
    return state.gallery.find((item) => item.slot === slot) || { slot, exists: false, src: `/images/t${slot}.jpg` };
  }

  function tbilisiToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tbilisi',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function fmtDay(dateString) {
    const date = new Date(`${dateString}T12:00:00Z`);
    if (Number.isNaN(date.getTime())) return dateString;
    try {
      return new Intl.DateTimeFormat(lang === 'ka' ? 'ka-GE' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
      }).format(date);
    } catch {
      return dateString;
    }
  }

  function fmtDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso || '').slice(0, 10);
    try {
      return new Intl.DateTimeFormat(lang === 'ka' ? 'ka-GE' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
      }).format(date);
    } catch {
      return String(iso).slice(0, 10);
    }
  }

  function statusInfo(reservation) {
    if (reservation.status === 'cancelled') {
      let key = 'status.cancelled';
      if (reservation.cancelledBy === 'admin') key = 'status.cancelledByStudio';
      else if (reservation.cancelledBy === 'customer') key = 'status.cancelledByYou';
      return { key, cls: 'cancelled' };
    }
    return { key: 'status.' + reservation.status, cls: reservation.status };
  }

  async function api(url, options) {
    const opts = options || {};
    const config = {
      method: opts.method || 'GET',
      credentials: 'same-origin',
      headers: { ...(opts.headers || {}) }
    };
    if (opts.body !== undefined) {
      config.body = opts.body;
      if (!config.headers['Content-Type']) config.headers['Content-Type'] = 'application/json';
    }
    let response;
    try {
      response = await fetch(url, config);
    } catch {
      const err = new Error('network');
      err.code = 'network';
      throw err;
    }
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    if (!response.ok) {
      const err = new Error(data.error || 'generic');
      err.code = data.error || 'generic';
      err.status = response.status;
      throw err;
    }
    return data;
  }

  async function loadGallery() {
    try {
      const data = await api('/api/gallery');
      const items = Array.isArray(data.items) ? data.items : [];
      const merged = emptyGallery().map((fallback, index) => {
        const found = items.find((item) => item.slot === index + 1);
        return found ? { slot: index + 1, exists: Boolean(found.exists), src: found.src || fallback.src } : fallback;
      });
      state.gallery = merged;
    } catch {
      state.gallery = emptyGallery();
    }
  }

  async function refreshMe() {
    try {
      const me = await api('/api/me');
      state.me = { customer: me.customer || null, admin: Boolean(me.admin) };
      if (state.me.admin) {
        state.adminData = await api('/api/admin/overview');
        state.reservations = [];
      } else if (state.me.customer) {
        const data = await api('/api/reservations');
        state.reservations = Array.isArray(data.reservations) ? data.reservations : [];
        state.adminData = null;
      } else {
        state.reservations = [];
        state.adminData = null;
      }
    } catch {
      state.me = { customer: null, admin: false };
      state.reservations = [];
      state.adminData = null;
    }
  }

  async function refreshAdmin() {
    try {
      state.adminData = await api('/api/admin/overview');
    } catch (err) {
      state.adminMsg = { type: 'error', text: errText(err) };
    }
  }

  function setRoute() {
    const path = location.pathname.replace(/\/+$/, '') || '/';
    if (path === '/admin') state.route = 'admin';
    else state.route = 'statue';
  }

  // ---------- shared pieces ----------

  function langSwitch() {
    return `<button class="lang-switch" type="button" data-action="switch-lang" aria-label="${esc(t('lang.label'))}">
      <span class="${lang === 'en' ? 'is-on' : ''}">EN</span><span class="${lang === 'ka' ? 'is-on' : ''}">ქარ</span>
    </button>`;
  }

  function brandMarkup(extraClass) {
    return `<a class="brand ${extraClass || ''}" href="${state.route === 'admin' || state.route === 'home' ? '/' : '/' + state.route}" aria-label="Veronica Tattoo">
      <span class="brand-mark" aria-hidden="true">V</span>
      <span class="brand-name">Veronica <em>Tattoo</em></span>
    </a>`;
  }

  function missingBlock(slot, mode) {
    const n = pad2(slot);
    const label = t('work.missing', { n });
    const hint = t('work.missingHint', { n });
    if (mode === 'hero') {
      return `<div class="img-missing missing-hero" role="img" aria-label="${esc(label)}">
        <span class="miss-kicker">${esc(t('hero.figLabel'))}</span>
        <span class="miss-num">${n}</span>
        <span class="miss-text">${esc(label)}</span>
        <span class="miss-hint">${esc(hint)}</span>
      </div>`;
    }
    if (mode === 'lightbox') {
      return `<div class="img-missing missing-lb" role="img" aria-label="${esc(label)}">
        <span class="miss-num">${n}</span>
        <span class="miss-text">${esc(label)}</span>
        <span class="miss-hint">${esc(hint)}</span>
      </div>`;
    }
    if (mode === 'admin') {
      return `<div class="img-missing missing-admin" role="img" aria-label="${esc(label)}"><span class="miss-num">${n}</span></div>`;
    }
    return `<span class="img-missing missing-grid" role="img" aria-label="${esc(label)}">
      <span class="miss-num">${n}</span>
      <span class="miss-text">${esc(t('work.missingShort'))}</span>
    </span>`;
  }

  function tickerMarkup() {
    const items = ['blackwork', 'fineline', 'ornamental', 'abstract', 'custom'];
    const one = items
      .map((key) => `<span class="ticker-item">${esc(t('ticker.' + key))}<span class="ticker-star" aria-hidden="true">✦</span></span>`)
      .join('');
    return `<div class="ticker" aria-hidden="true"><div class="ticker-track">${one}${one}</div></div>`;
  }

  // ---------- site sections ----------

  function renderHero(theme) {
    const slot = theme.heroSlot;
    const entry = galleryEntry(slot);
    const cap = t('cap.' + slot);
    const media = entry.exists
      ? `<img class="hero-img" src="${esc(entry.src)}" alt="${esc(cap)}" data-slot="${slot}" decoding="async">`
      : missingBlock(slot, 'hero');

    return `<section class="hero" aria-labelledby="heroTitle">
      <div class="hero-copy">
        <p class="eyebrow"><span class="eyebrow-rule" aria-hidden="true"></span>${esc(t('hero.eyebrow'))}</p>
        <h1 class="hero-title" id="heroTitle"><span class="hero-title-main">Veronica</span><span class="hero-title-sub">Tattoo</span></h1>
        <p class="hero-lede">${esc(t('hero.lede'))}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#booking">${esc(t('hero.cta'))}<span aria-hidden="true">↗</span></a>
          <a class="btn btn-ghost" href="#work">${esc(t('hero.work'))}</a>
        </div>
        <p class="hero-address"><span class="pin-dot" aria-hidden="true"></span>${esc(t('hero.address'))}</p>
      </div>
      <div class="hero-visual">
        <span class="hero-vertical" aria-hidden="true">${esc(t('hero.vertical'))}</span>
        <figure class="hero-figure">
          <div class="hero-media">${media}</div>
          <figcaption class="hero-caption">
            <span class="hero-figlabel">${esc(t('hero.figLabel'))}</span>
            <span class="hero-figcap">${pad2(slot)} — ${esc(cap)}</span>
          </figcaption>
        </figure>
        <div class="hero-stamp" aria-hidden="true">
          <span class="stamp-letter">V</span>
          <span class="stamp-sub">${lang === 'ka' ? 'თბ' : 'TB'}</span>
        </div>
      </div>
    </section>`;
  }

  function renderStudio() {
    const steps = [1, 2, 3]
      .map(
        (n) => `<li class="process-item">
          <span class="process-num">${pad2(n)}</span>
          <div><h3 class="process-title">${esc(t(`process.${n}.title`))}</h3><p>${esc(t(`process.${n}.text`))}</p></div>
        </li>`
      )
      .join('');
    return `<section id="studio" class="section studio">
      <div class="shell studio-grid">
        <div class="studio-intro">
          <p class="section-label">${esc(t('studio.label'))}</p>
          <h2 class="section-title">${esc(t('studio.title'))}</h2>
          <p class="studio-pull">${esc(t('studio.pull'))}</p>
        </div>
        <div class="studio-body">
          <p>${esc(t('studio.p1'))}</p>
          <p>${esc(t('studio.p2'))}</p>
          <ol class="process-list">${steps}</ol>
        </div>
      </div>
    </section>`;
  }

  function renderGallery(options) {
    const lazy = !options || options.lazy !== false;
    const clean = Boolean(options && options.clean);
    return state.gallery
      .map((entry, index) => {
        const slot = index + 1;
        const cap = t('cap.' + slot);
        const cleanLabel = t('statue.portfolio.openImage', { n: pad2(slot) });
        const media = entry.exists
          ? `<img class="gallery-img" src="${esc(entry.src)}" alt="${esc(clean ? cleanLabel : cap)}" data-slot="${slot}"${lazy ? ' loading="lazy"' : ''} decoding="async" draggable="false">`
          : missingBlock(slot, 'grid');
        if (clean) {
          return `<button class="gallery-item gallery-item-clean${entry.exists ? '' : ' is-missing'}" type="button" data-action="open-lightbox" data-index="${index}" aria-label="${esc(cleanLabel)}">
            <span class="gallery-media">${media}</span>
          </button>`;
        }
        return `<button class="gallery-item${entry.exists ? '' : ' is-missing'}" type="button" data-action="open-lightbox" data-index="${index}" aria-label="${esc(t('work.view', { n: pad2(slot), cap }))}">
          <span class="gallery-media">
            ${media}
            <span class="gallery-num" aria-hidden="true">${pad2(slot)}</span>
            <span class="gallery-hover" aria-hidden="true">${esc(t('work.open'))} <span>↗</span></span>
          </span>
          <span class="gallery-meta">
            <span class="gallery-cap">${esc(cap)}</span>
            <span class="gallery-file">t${slot}.jpg</span>
          </span>
        </button>`;
      })
      .join('');
  }

  function renderWork() {
    return `<section id="work" class="section work">
      <div class="shell">
        <header class="section-head work-head">
          <div class="section-head-main">
            <p class="section-label">${esc(t('work.label'))}</p>
            <h2 class="section-title">${esc(t('work.title'))}</h2>
          </div>
          <div class="work-aside">
            <p>${esc(t('work.sub'))}</p>
            <p class="work-count">${esc(t('work.count'))}</p>
          </div>
        </header>
        <div class="gallery-grid" role="list" aria-label="${esc(t('gallery.no'))}">${renderGallery()}</div>
      </div>
    </section>`;
  }

  function messageHtml(message) {
    if (!message) return '';
    const role = message.type === 'error' ? 'alert' : 'status';
    return `<p class="form-msg ${esc(message.type || 'info')}" role="${role}">${esc(message.text)}</p>`;
  }

  function renderAuth() {
    const tab = state.authTab;
    const busy = state.busy === 'auth';
    const draft = state.authDraft || { name: '', email: '' };
    return `<div class="panel auth-panel">
      <div class="auth-tabs" role="tablist">
        <button type="button" role="tab" aria-selected="${tab === 'login'}" class="auth-tab${tab === 'login' ? ' is-active' : ''}" data-action="auth-tab" data-tab="login">${esc(t('auth.signIn'))}</button>
        <button type="button" role="tab" aria-selected="${tab === 'register'}" class="auth-tab${tab === 'register' ? ' is-active' : ''}" data-action="auth-tab" data-tab="register">${esc(t('auth.register'))}</button>
      </div>
      <form id="authForm" class="form" novalidate>
        ${tab === 'register' ? `<div class="field"><label for="authName">${esc(t('auth.name'))}</label><input id="authName" name="name" type="text" autocomplete="name" maxlength="80" placeholder="${esc(t('auth.namePh'))}" value="${esc(draft.name || '')}" required></div>` : ''}
        <div class="field"><label for="authEmail">${esc(t('auth.email'))}</label><input id="authEmail" name="email" type="email" autocomplete="email" maxlength="254" placeholder="${esc(t('auth.emailPh'))}" value="${esc(draft.email || '')}" required></div>
        <div class="field"><label for="authPassword">${esc(t('auth.password'))}</label><input id="authPassword" name="password" type="password" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}" maxlength="200" placeholder="${esc(t('auth.passwordPh'))}" ${tab === 'register' ? 'minlength="8"' : ''} required></div>
        ${messageHtml(state.authMsg)}
        <button class="btn btn-primary btn-wide" type="submit" ${busy ? 'disabled' : ''}>${esc(busy ? t(tab === 'login' ? 'auth.signingIn' : 'auth.creating') : t(tab === 'login' ? 'auth.signInBtn' : 'auth.registerBtn'))}</button>
      </form>
    </div>`;
  }

  function renderReservation(reservation) {
    const info = statusInfo(reservation);
    const active = reservation.status === 'pending' || reservation.status === 'confirmed';
    const busy = state.customerBusyId === reservation.id;
    return `<article class="res-card status-${info.cls}" data-res="${esc(reservation.id)}">
      <div class="res-top">
        <span class="res-when">${esc(fmtDay(reservation.date))} <span class="res-time">${esc(reservation.time)}</span></span>
        <span class="status-badge status-${info.cls}">${esc(t(info.key))}</span>
      </div>
      <div class="res-details">
        <span>${esc(t('account.style.' + reservation.style))}</span>
        <span>${esc(reservation.placement)}</span>
        ${reservation.size ? `<span>${esc(reservation.size)}</span>` : ''}
      </div>
      ${reservation.notes ? `<p class="res-notes">${esc(reservation.notes)}</p>` : ''}
      ${active ? `<button type="button" class="link-btn danger res-cancel" data-action="cancel-booking" data-id="${esc(reservation.id)}" ${busy ? 'disabled' : ''}>${esc(busy ? t('account.cancelling') : t('common.cancel'))}</button>` : ''}
    </article>`;
  }

  function renderCustomerArea() {
    const customer = state.me.customer;
    const busy = state.busy === 'booking';
    const draft = state.bookingDraft || blankBooking();
    const options = STYLE_KEYS.map(
      (key) => `<option value="${key}"${draft.style === key ? ' selected' : ''}>${esc(t('account.style.' + key))}</option>`
    ).join('');
    const bookings = state.reservations.length
      ? `<div class="res-list">${state.reservations.map(renderReservation).join('')}</div>`
      : `<p class="empty-note">${esc(t('account.none'))}</p>`;

    return `<div class="account-area">
      <div class="account-head">
        <div class="account-id">
          <span class="avatar" aria-hidden="true">${esc((customer.name || '?').trim().charAt(0).toUpperCase())}</span>
          <div>
            <p class="account-email">${esc(t('account.signedInAs', { email: customer.email }))}</p>
          </div>
        </div>
        <button type="button" class="btn btn-small btn-ghost" data-action="logout">${esc(t('common.signOut'))}</button>
      </div>
      ${messageHtml(state.flash)}
      <div class="panel book-panel">
        <h3 class="panel-title">${esc(t('account.bookTitle'))}</h3>
        <form id="bookingForm" class="form booking-form" novalidate>
          <div class="field-row">
            <div class="field"><label for="bookDate">${esc(t('account.date'))}</label><input id="bookDate" name="date" type="date" min="${tbilisiToday()}" value="${esc(draft.date)}" required></div>
            <div class="field"><label for="bookTime">${esc(t('account.time'))}</label><input id="bookTime" name="time" type="time" value="${esc(draft.time)}" required></div>
          </div>
          <div class="field"><label for="bookPlacement">${esc(t('account.placement'))}</label><input id="bookPlacement" name="placement" type="text" maxlength="120" placeholder="${esc(t('account.placementPh'))}" value="${esc(draft.placement)}" required></div>
          <div class="field-row">
            <div class="field"><label for="bookStyle">${esc(t('account.styleLabel'))}</label><select id="bookStyle" name="style" required><option value="">${esc(t('account.chooseStyle'))}</option>${options}</select></div>
            <div class="field"><label for="bookSize">${esc(t('account.size'))} <span class="opt">(${esc(t('common.optional'))})</span></label><input id="bookSize" name="size" type="text" maxlength="60" placeholder="${esc(t('account.sizePh'))}" value="${esc(draft.size)}"></div>
          </div>
          <div class="field"><label for="bookNotes">${esc(t('account.notes'))} <span class="opt">(${esc(t('common.optional'))})</span></label><textarea id="bookNotes" name="notes" rows="3" maxlength="1000" placeholder="${esc(t('account.notesPh'))}">${esc(draft.notes)}</textarea></div>
          ${messageHtml(state.bookingMsg)}
          <button class="btn btn-primary btn-wide" type="submit" ${busy ? 'disabled' : ''}>${esc(busy ? t('account.submitting') : t('account.submit'))}</button>
        </form>
      </div>
      <div class="my-bookings">
        <div class="my-bookings-head"><h3 class="panel-title">${esc(t('account.myBookings'))}</h3><span class="count-badge">${state.reservations.length}</span></div>
        ${bookings}
      </div>
    </div>`;
  }

  function renderBookingPanel() {
    if (state.me.admin) {
      return `<div class="panel admin-note">
        <a class="btn btn-primary" href="/admin">${esc(t('auth.goAdmin'))}<span aria-hidden="true">↗</span></a>
      </div>`;
    }
    if (!state.me.customer) return renderAuth();
    return renderCustomerArea();
  }

  function renderBooking() {
    return `<section id="booking" class="section booking">
      <div class="shell booking-grid">
        <div class="booking-copy">
          <p class="section-label">${esc(t('booking.label'))}</p>
          <h2 class="section-title">${esc(t('booking.title'))}</h2>
          <p class="booking-intro">${esc(t('booking.intro'))}</p>
          <div class="booking-ornament" aria-hidden="true"><span>V</span></div>
        </div>
        <div class="booking-panel-wrap">${renderBookingPanel()}</div>
      </div>
    </section>`;
  }

  function renderVisit() {
    return `<section id="visit" class="section visit">
      <div class="shell visit-grid">
        <div class="visit-heading">
          <p class="section-label">${esc(t('visit.label'))}</p>
          <h2 class="section-title">${esc(t('visit.title'))}</h2>
        </div>
        <div class="visit-card">
          <p class="visit-name">${esc(t('visit.name'))}</p>
          <p class="visit-street">${esc(t('visit.street'))}</p>
          <p class="visit-city">${esc(t('visit.city'))}</p>
          <p class="visit-note">${esc(t('visit.note'))}</p>
          <a class="btn btn-primary" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer">${esc(t('visit.map'))}<span aria-hidden="true">↗</span></a>
          <p class="visit-mapnote">${esc(t('visit.mapNote'))}</p>
        </div>
      </div>
    </section>`;
  }

  function renderFooter() {
    const links = ['work', 'studio', 'booking', 'visit']
      .map((key) => `<a href="#${key}">${esc(t('nav.' + key))}</a>`)
      .join('');
    return `<footer class="site-footer">
      <div class="shell footer-grid">
        <div class="footer-brand">
          <span class="brand-mark" aria-hidden="true">V</span>
          <div><p class="footer-name">Veronica <em>Tattoo</em></p><p class="footer-tag">${esc(t('footer.tagline'))}</p></div>
        </div>
        <nav class="footer-nav" aria-label="${esc(t('nav.primary'))}">${links}</nav>
        <div class="footer-meta">
          <a href="/admin">${esc(t('footer.admin'))}</a>
          <span>${esc(t('footer.rights'))}</span>
        </div>
      </div>
    </footer>`;
  }

  function renderLightbox() {
    if (state.lightbox == null) return '';
    const index = state.lightbox;
    const slot = index + 1;
    const entry = galleryEntry(slot);
    const cap = t('cap.' + slot);
    const media = entry.exists
      ? `<img class="lb-img" src="${esc(entry.src)}" alt="${esc(cap)}" data-slot="${slot}" decoding="async">`
      : missingBlock(slot, 'lightbox');
    return `<div class="lightbox" data-action="lightbox-backdrop" role="dialog" aria-modal="true" aria-label="${esc(t('gallery.no'))}">
      <div class="lightbox-inner">
        <button class="lb-close" type="button" data-action="lb-close" aria-label="${esc(t('gallery.close'))}">✕</button>
        <button class="lb-nav lb-prev" type="button" data-action="lb-prev" aria-label="${esc(t('gallery.prev'))}">←</button>
        <figure class="lb-figure">
          <div class="lb-media">${media}</div>
          <figcaption class="lb-caption">
            ${state.route === 'statue' ? '' : `<span class="lb-cap">${esc(cap)}</span>`}
            <span class="lb-count">${esc(t('gallery.counter', { a: pad2(slot), b: SLOT_COUNT }))}</span>
          </figcaption>
        </figure>
        <button class="lb-nav lb-next" type="button" data-action="lb-next" aria-label="${esc(t('gallery.next'))}">→</button>
      </div>
    </div>`;
  }

  function headerMarkup(themeId) {
    const accountLink = state.me.admin
      ? `<a class="account-chip" href="/admin">${esc(t('common.admin'))}</a>`
      : state.me.customer
        ? `<a class="account-chip" href="#booking">${esc(state.me.customer.name.split(' ')[0])}</a>`
        : `<a class="account-chip" href="#booking">${esc(t('common.signIn'))}</a>`;
    return `<header class="site-header">
      <div class="shell header-inner">
        ${brandMarkup()}
        <nav class="main-nav" aria-label="${esc(t('nav.primary'))}">
          <a href="#studio">${esc(t('nav.studio'))}</a>
          <a href="#work">${esc(t('nav.work'))}</a>
          <a href="#booking">${esc(t('nav.booking'))}</a>
          <a href="#visit">${esc(t('nav.visit'))}</a>
        </nav>
        <div class="header-actions">
          ${langSwitch()}
          ${accountLink}
        </div>
      </div>
    </header>`;
  }

  function renderSite(theme) {
    return `<a class="skip-link" href="#main">${esc(t('skip'))}</a>
    ${headerMarkup(theme.key)}
    <main id="main">
      ${renderHero(theme)}
      ${tickerMarkup()}
      ${renderStudio()}
      ${renderWork()}
      ${renderBooking()}
      ${renderVisit()}
    </main>
    ${renderFooter()}
    <div id="lightboxRoot">${renderLightbox()}</div>`;
  }

  // ---------- home chooser ----------

  function renderChooser() {
    const cards = Object.values(THEMES)
      .map((theme) => {
        const swatches = theme.colors
          .map((color) => `<span style="background:${color}"></span>`)
          .join('');
        return `<a class="choice-card choice-${theme.key}" href="/${theme.key}" style="--c1:${theme.colors[0]};--c2:${theme.colors[1]};--c3:${theme.colors[2]};--c4:${theme.colors[3] || theme.colors[2]}">
          <div class="choice-top"><span class="choice-letter">${theme.letter}</span><span class="choice-meta">13 photos · EN / ქარ</span></div>
          <div class="choice-swatches" aria-hidden="true">${swatches}</div>
          <h2>${esc(theme.name)}</h2>
          <p>${esc(theme.sub[lang])}</p>
          <span class="choice-open">${esc(t('chooser.open'))} <span aria-hidden="true">→</span></span>
        </a>`;
      })
      .join('');
    return `<div class="chooser-page">
      <header class="chooser-head">
        <a class="brand" href="/" aria-label="Veronica Tattoo"><span class="brand-mark" aria-hidden="true">V</span><span class="brand-name">Veronica <em>Tattoo</em></span></a>
        <div class="header-actions">${langSwitch()}<a class="account-chip" href="/a">A</a></div>
      </header>
      <main class="chooser-main">
        <p class="eyebrow"><span class="eyebrow-rule" aria-hidden="true"></span>${esc(t('chooser.eyebrow'))}</p>
        <h1 class="chooser-title">${esc(t('chooser.titleA'))} <em>${esc(t('chooser.titleB'))}</em></h1>
        <p class="chooser-sub">${esc(t('chooser.sub'))}</p>
        <div class="chooser-grid">${cards}</div>
        <div class="chooser-foot"><p>${esc(t('chooser.note'))}</p><a class="chooser-admin" href="/admin">${esc(t('chooser.admin'))} <span aria-hidden="true">↗</span></a></div>
      </main>
    </div>`;
  }

  // ---------- statue (gothic version) ----------

  function stIcon(name, extraClass) {
    const cls = `st-ico${extraClass ? ' ' + extraClass : ''}`;
    const open = `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">`;
    switch (name) {
      case 'compass':
        return `${open}<path d="M32 1 34.6 27.2 61 8 38.8 29.4 63 32 38.8 34.6 61 56 34.6 36.8 32 63 29.4 36.8 3 56 25.2 34.6 1 32 25.2 29.4 3 8 29.4 27.2Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="miter"/><circle cx="32" cy="32" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="32" cy="32" r="1.4" fill="currentColor"/></svg>`;
      case 'star':
        return `${open}<path d="M32 2 35.4 27 62 32 35.4 37 32 62 28.6 37 2 32 28.6 27Z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M32 17 34 30 47 32 34 34 32 47 30 34 17 32 30 30Z" fill="currentColor"/></svg>`;
      case 'line':
        return `${open}<path d="M32 2 33.6 29 62 32 33.6 35 32 62 30.4 35 2 32 30.4 29Z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M32 15 33 30.6 47 32 33 33.4 32 49 31 33.4 17 32 31 30.6Z" fill="currentColor"/></svg>`;
      case 'diamond':
        return `${open}<path d="M32 3 41 24 41 32 32 61 23 32 23 24Z" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M32 17 36 32 32 47 28 32Z" fill="currentColor"/><path d="M32 0v17M32 47v17M14 32H4M60 32H50" fill="none" stroke="currentColor" stroke-width="1.2"/></svg>`;
      case 'thorn':
        return `${open}<path d="M32 3 39 22 58 15 45 31 61 40 42 41 44 59 32 45 20 59 22 41 3 40 19 31 6 15 25 22Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="miter"/><path d="M32 22 37 32 32 42 27 32Z" fill="currentColor"/></svg>`;
      case 'moon':
        return `${open}<path d="M41 6a26 26 0 1 0 13 44A22 22 0 0 1 41 6Z" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M49 13 50.8 18.2 56 20 50.8 21.8 49 27 47.2 21.8 42 20 47.2 18.2Z" fill="currentColor"/></svg>`;
      case 'spike':
        return `${open}<path d="M32 1 34.4 26 52 10 37.6 28.6 56 32 37.6 35.4 52 54 34.4 38 32 63 29.6 38 12 54 26.4 35.4 8 32 26.4 28.6 12 10 29.6 26Z" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M32 16 34 30 48 32 34 34 32 48 30 34 16 32 30 30Z" fill="currentColor"/></svg>`;
      default:
        return '';
    }
  }

  function stFlourish(side) {
    return `<svg class="st-flourish st-flourish-${side}" viewBox="0 0 300 360" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round">
        <path d="M272 16C150 42 66 112 66 196c0 58 36 106 94 146"/>
        <path d="M240 42C148 66 100 124 108 188c6 46 36 82 78 112"/>
        <path d="M182 68c-44 14-70 42-76 78M198 100c-28 10-50 30-58 54"/>
      </g>
      <g fill="currentColor">
        <path d="M128 46l-4-18 16 12zM88 88l-18-2 14 11zM64 142l-18 4 16 8zM62 198l-16 10 18 2zM86 246l-8 18 16-8z"/>
        <path d="M196 78l16-8-8 17zM148 118l18-2-15 10zM136 174l18 4-17 6z"/>
      </g>
    </svg>`;
  }

  function renderStatueHeader() {
    const links = [
      ['home', '#home'],
      ['about', '#contact'],
      ['artists', '#portfolio'],
      ['portfolio', '#portfolio'],
      ['contact', '#contact']
    ];
    const nav = links
      .map(
        ([key, href], index) =>
          `<a class="st-nav-${key}${index === 0 ? ' is-active' : ''}" href="${href}"${index === 0 ? ' aria-current="page"' : ''}>${esc(t('statue.nav.' + key))}</a>`
      )
      .join('');
    return `<header class="st-header${state.navOpen ? ' nav-open' : ''}">
      <div class="st-header-inner">
        <a class="st-mark" href="#home" aria-label="Veronica Tattoo">
          <img class="st-mark-img" src="/images/hero-mark.png" width="64" height="78" alt="">
          <span class="st-mark-text">Veronica Tattoo</span>
        </a>
        <nav class="st-nav" id="stNav" aria-label="${esc(t('nav.primary'))}">
          ${nav}
          <a class="st-nav-book st-btn st-btn-outline" href="#booking"><span>${esc(t('statue.book'))}</span></a>
        </nav>
        <div class="st-header-cta">
          <button class="st-lang" type="button" data-action="switch-lang" aria-label="${esc(t('lang.label'))}"><span class="${lang === 'en' ? 'is-on' : ''}">EN</span><i aria-hidden="true">/</i><span class="${lang === 'ka' ? 'is-on' : ''}">ქარ</span></button>
          <a class="st-btn st-btn-outline st-btn-cta" href="#booking"><span class="st-btn-label">${esc(t('statue.book'))}</span></a>
          <button class="st-menu-btn" type="button" data-action="toggle-nav" aria-expanded="${state.navOpen}" aria-label="${esc(t('statue.menu'))}" aria-controls="stNav"><span></span><span></span><span></span></button>
        </div>
      </div>
    </header>`;
  }

  function renderStatueHero() {
    const cats = [
      ['custom', 1],
      ['fineline', 2],
      ['blackgrey', 3],
      ['ornamental', 4],
      ['coverups', 5]
    ];
    const desktopCats = cats
      .map(
        ([key, n]) =>
          `<a class="st-cat-d st-cat-d-${n}" href="#portfolio"><span>${esc(t('statue.cat.' + key))}</span></a>`
      )
      .join('');
    const mobileCats = cats
      .map(
        ([key, n]) =>
          `<a class="st-cat" href="#portfolio"><img class="st-cat-ico" src="/images/hero-cat-${n}.png" width="42" height="48" alt="" loading="lazy"><span class="st-cat-label">${esc(t('statue.cat.' + key))}</span></a>`
      )
      .join('');
    return `<section class="st-hero-stage" id="home" aria-label="Veronica Tattoo">
      <img class="st-stage-bg" src="/images/hero-ref.jpg" width="1320" height="638" alt="${esc(t('statue.heroAlt'))}">
      ${renderStatueHeader()}
      <div class="st-hero-d">
        <a class="st-btn st-btn-outline st-book-now st-book-now-d" href="#booking"><span class="st-btn-label">${esc(t('statue.bookNow'))}</span><span class="st-btn-arrow" aria-hidden="true">→</span></a>
        <nav class="st-cats-d" aria-label="${esc(t('statue.categories.label'))}">${desktopCats}</nav>
      </div>
      <div class="st-hero-m">
        <div class="st-m-stage">
          <div class="st-m-art" aria-hidden="true">
            <img class="st-m-shoulder" src="/images/hero-shoulder.jpg" alt="">
            <img class="st-m-statue" src="/images/statue.jpg?v=2" alt="">
          </div>
          <div class="st-m-lockup">
            <h1 class="st-m-logo"><img src="/images/hero-logo.png" width="636" height="380" alt="${esc(t('statue.heroAlt'))}"></h1>
            <a class="st-btn st-btn-outline st-book-now st-book-now-m" href="#booking"><span class="st-btn-label">${esc(t('statue.bookNow'))}</span><span class="st-btn-arrow" aria-hidden="true">→</span></a>
          </div>
        </div>
        <nav class="st-cats-m" aria-label="${esc(t('statue.categories.label'))}"><div class="st-cats-m-inner">${mobileCats}</div></nav>
      </div>
    </section>`;
  }

  function renderStatueStrip() {
    const slots = [5, 8, 3, 10, 4];
    const items = slots
      .map((slot) => {
        const entry = galleryEntry(slot);
        const cap = t('cap.' + slot);
        const media = entry.exists
          ? `<img src="${esc(entry.src)}" alt="${esc(cap)}" decoding="async" draggable="false">`
          : '';
        return `<button class="st-strip-item${entry.exists ? '' : ' is-missing'}" type="button" data-action="open-lightbox" data-index="${slot - 1}" aria-label="${esc(t('statue.portfolio.openImage', { n: pad2(slot) }))}">
          ${media}
        </button>`;
      })
      .join('');
    return `<section class="st-strip" aria-label="${esc(t('statue.strip.label'))}">
      <div class="st-strip-inner">${items}</div>
    </section>`;
  }

  function renderStatuePortfolio() {
    return `<section class="st-section st-portfolio" id="portfolio">
      <div class="st-shell">
        <header class="st-sec-head st-sec-head-min">
          <h2 class="st-h2">${esc(t('statue.portfolio.title'))}</h2>
        </header>
        <div class="gallery-grid st-gallery" role="list" aria-label="${esc(t('gallery.no'))}">${renderGallery({ lazy: false, clean: true })}</div>
      </div>
    </section>`;
  }

  function renderStatueBooking() {
    return `<section class="st-section st-booking" id="booking">
      <div class="st-shell st-booking-grid">
        <div class="st-booking-copy">
          <h2 class="st-h2">${esc(t('statue.booking.title'))}</h2>
        </div>
        <div class="st-booking-panel">${renderBookingPanel()}</div>
      </div>
    </section>`;
  }

  function renderStatueContact() {
    return `<section class="st-section st-contact" id="contact">
      <div class="st-shell st-contact-grid">
        <div class="st-contact-copy">
          <h2 class="st-h2">${esc(t('statue.contact.title'))}</h2>
          <p class="st-address">${esc(t('statue.contact.address'))}</p>
          <div class="st-contact-actions">
            <a class="st-btn st-btn-outline" href="${MAPS_URL}" target="_blank" rel="noopener noreferrer"><span class="st-btn-label">${esc(t('statue.contact.maps'))}</span><span class="st-btn-arrow" aria-hidden="true">↗</span></a>
            <a class="st-btn st-btn-outline" href="#booking"><span class="st-btn-label">${esc(t('statue.book'))}</span></a>
          </div>
        </div>
        <div class="st-contact-card">
          <span class="st-contact-mark" aria-hidden="true">${stIcon('compass')}</span>
          <dl class="st-contact-list">
            <div class="st-contact-row">
              <dt>${esc(t('statue.contact.hoursLabel'))}</dt>
              <dd><span class="st-open-dot" aria-hidden="true"></span>${esc(t('statue.contact.hours'))}</dd>
            </div>
            <div class="st-contact-row">
              <dt>${esc(t('statue.contact.phoneLabel'))}</dt>
              <dd><a href="tel:${esc(STUDIO_PHONE)}">${esc(STUDIO_PHONE)}</a></dd>
            </div>
            <div class="st-contact-row">
              <dt>${esc(t('statue.contact.emailLabel'))}</dt>
              <dd><a href="mailto:${esc(STUDIO_EMAIL)}">${esc(STUDIO_EMAIL)}</a></dd>
            </div>
          </dl>
        </div>
      </div>
    </section>`;
  }

  function renderStatueFooter() {
    const links = [
      ['home', '#home'],
      ['about', '#contact'],
      ['artists', '#portfolio'],
      ['portfolio', '#portfolio'],
      ['contact', '#contact']
    ]
      .map(([key, href]) => `<a href="${href}">${esc(t('statue.nav.' + key))}</a>`)
      .join('');
    return `<footer class="st-footer">
      <div class="st-shell st-footer-inner">
        <p class="st-footer-name">Veronica Tattoo</p>
        <nav class="st-footer-nav" aria-label="${esc(t('nav.primary'))}">${links}</nav>
        <div class="st-footer-meta">
          <a href="/admin">${esc(t('statue.footer.admin'))}</a>
        </div>
      </div>
      <div class="st-shell st-footer-contact">
        <span class="st-footer-open"><span class="st-open-dot" aria-hidden="true"></span>${esc(t('statue.contact.hours'))}</span>
        <a href="tel:${esc(STUDIO_PHONE)}">${esc(STUDIO_PHONE)}</a>
        <a href="mailto:${esc(STUDIO_EMAIL)}">${esc(STUDIO_EMAIL)}</a>
      </div>
    </footer>`;
  }

  function renderStatue() {
    return `<a class="skip-link" href="#main">${esc(t('skip'))}</a>
    <main id="main">
      ${renderStatueHero()}
      ${renderStatueStrip()}
      ${renderStatuePortfolio()}
      ${renderStatueBooking()}
      ${renderStatueContact()}
    </main>
    ${renderStatueFooter()}
    <div id="lightboxRoot">${renderLightbox()}</div>`;
  }

  // ---------- admin ----------

  function renderAdminMsg() {
    return messageHtml(state.adminMsg);
  }

  function renderAdminLogin() {
    return `<div class="admin-login-page">
      <header class="admin-simple-head">
        ${brandMarkup('admin-brand')}
        <div class="header-actions">${langSwitch()}<a class="admin-back" href="/">${esc(t('admin.backSite'))}</a></div>
      </header>
      <main class="admin-login-main">
        <div class="admin-login-card">
          <p class="admin-kicker">${esc(t('common.adminPanel'))}</p>
          <h1>${esc(t('admin.loginTitle'))}</h1>
          <p class="admin-sub">${esc(t('admin.loginSub'))}</p>
          ${messageHtml(state.adminMsg)}
          <form id="adminLoginForm" class="form" novalidate>
            <div class="field"><label for="adminEmail">${esc(t('admin.username'))}</label><input id="adminEmail" name="email" type="email" autocomplete="username" maxlength="254" placeholder="${esc(t('admin.emailPh'))}" value="${esc(state.adminDraft.email || '')}" required></div>
            <div class="field"><label for="adminPass">${esc(t('admin.password'))}</label><input id="adminPass" name="password" type="password" autocomplete="current-password" maxlength="200" required></div>
            <button class="btn btn-primary btn-wide" type="submit" ${state.busy === 'adminLogin' ? 'disabled' : ''}>${esc(state.busy === 'adminLogin' ? t('admin.loggingIn') : t('admin.loginBtn'))}</button>
          </form>
          <p class="admin-demo">${esc(t('admin.emailHint'))}</p>
        </div>
      </main>
    </div>`;
  }

  function renderAdminBooking(reservation) {
    const info = statusInfo(reservation);
    const active = reservation.status === 'pending' || reservation.status === 'confirmed';
    const busy = state.adminBusyId === reservation.id;
    const actions = [];
    if (reservation.status === 'pending') {
      actions.push(`<button type="button" class="btn btn-small btn-primary" data-action="admin-confirm" data-id="${esc(reservation.id)}" ${busy ? 'disabled' : ''}>${esc(t('admin.confirm'))}</button>`);
    }
    if (active) {
      actions.push(`<button type="button" class="btn btn-small btn-danger" data-action="admin-cancel" data-id="${esc(reservation.id)}" ${busy ? 'disabled' : ''}>${esc(busy ? t('admin.busy') : t('admin.cancelBooking'))}</button>`);
    }
    actions.push(`<button type="button" class="btn btn-small btn-delete" data-action="admin-delete" data-id="${esc(reservation.id)}" ${busy ? 'disabled' : ''}>${esc(t('admin.deleteBooking'))}</button>`);
    return `<article class="admin-booking status-${info.cls}" data-booking="${esc(reservation.id)}">
      <div class="admin-booking-top">
        <div>
          <p class="admin-booking-who">${esc(t('admin.reservationFor', { name: reservation.name, email: reservation.email }))}</p>
          <p class="admin-booking-when">${esc(t('admin.bookingDetails', { date: fmtDay(reservation.date), time: reservation.time }))}</p>
        </div>
        <span class="status-badge status-${info.cls}">${esc(t(info.key))}</span>
      </div>
      <dl class="admin-dl">
        <div><dt>${esc(t('booking.captionPlacement'))}</dt><dd>${esc(reservation.placement)}</dd></div>
        <div><dt>${esc(t('booking.captionStyle'))}</dt><dd>${esc(t('account.style.' + reservation.style))}</dd></div>
        ${reservation.size ? `<div><dt>${esc(t('booking.captionSize'))}</dt><dd>${esc(reservation.size)}</dd></div>` : ''}
        <div><dt>${esc(t('booking.captionTime'))}</dt><dd>${esc(reservation.time)}</dd></div>
      </dl>
      <p class="admin-notes ${reservation.notes ? '' : 'is-empty'}">${esc(reservation.notes || t('admin.notesNone'))}</p>
      ${actions.length ? `<div class="admin-actions">${actions.join('')}</div>` : ''}
    </article>`;
  }

  function renderAdminCustomer(customer) {
    const busy = state.adminBusyId === customer.id;
    return `<article class="admin-customer${customer.blocked ? ' is-blocked' : ''}" data-customer="${esc(customer.id)}">
      <div class="cust-main">
        <span class="avatar" aria-hidden="true">${esc((customer.name || '?').trim().charAt(0).toUpperCase())}</span>
        <div>
          <p class="cust-name">${esc(customer.name)}</p>
          <p class="cust-email">${esc(customer.email)}</p>
          <p class="cust-joined">${esc(t('admin.joined', { date: fmtDate(customer.createdAt) }))}</p>
        </div>
      </div>
      <div class="cust-side">
        <span class="status-badge ${customer.blocked ? 'status-cancelled' : 'status-confirmed'}">${esc(t(customer.blocked ? 'admin.blocked' : 'admin.active'))}</span>
        <button type="button" class="btn btn-small ${customer.blocked ? 'btn-primary' : 'btn-danger'}" data-action="${customer.blocked ? 'admin-unblock' : 'admin-block'}" data-id="${esc(customer.id)}" data-name="${esc(customer.name)}" ${busy ? 'disabled' : ''}>${esc(busy ? t('admin.busy') : t(customer.blocked ? 'admin.unblock' : 'admin.block'))}</button>
      </div>
    </article>`;
  }

  function renderAdminGallery() {
    const slots = state.gallery
      .map((entry) => {
        const thumb = entry.exists
          ? `<img src="${esc(entry.src)}" alt="t${entry.slot}.jpg" loading="lazy" decoding="async">`
          : missingBlock(entry.slot, 'admin');
        return `<figure class="admin-slot${entry.exists ? ' is-ready' : ' is-missing'}">
          <div class="admin-thumb">${thumb}</div>
          <figcaption>
            <div class="slot-line"><strong>t${entry.slot}.jpg</strong><span class="slot-status">${esc(t(entry.exists ? 'admin.slotReady' : 'admin.slotMissing'))}</span></div>
            <label class="slot-replace">${esc(t('admin.replace'))}<input type="file" accept="image/jpeg,image/png,image/webp" data-slot-upload="${entry.slot}"></label>
          </figcaption>
        </figure>`;
      })
      .join('');
    const readyCount = state.gallery.filter((entry) => entry.exists).length;
    return `<section class="admin-section" id="gallery-admin">
      <div class="admin-sec-head"><h2>${esc(t('admin.gallery'))}</h2><span class="admin-count">${readyCount} / ${SLOT_COUNT}</span></div>
      <p class="admin-sub">${esc(t('admin.gallerySub'))}</p>
      <div class="import-box">
        <div class="import-copy">
          <h3>${esc(t('admin.bulkLabel'))}</h3>
          <p>${esc(t('admin.bulkHint'))}</p>
          <p class="import-note">${esc(t('admin.mediaNote'))}</p>
        </div>
        <div class="import-controls">
          <label class="btn btn-ghost file-label">${esc(t('admin.bulkLabel'))}<input id="bulkUploadInput" class="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple></label>
          <span id="bulkCount" class="bulk-count">${state.pendingBulkFiles.length ? esc(t('admin.filesSelected', { count: state.pendingBulkFiles.length })) : ''}</span>
          <button class="btn btn-primary" type="button" data-action="import-bulk" ${state.busy === 'upload' ? 'disabled' : ''}>${esc(state.busy === 'upload' ? t('admin.busy') : t('admin.bulkBtn'))}</button>
        </div>
      </div>
      <div class="admin-gallery-grid">${slots}</div>
    </section>`;
  }

  function renderAdminDashboard() {
    if (!state.adminData) return renderAdminLogin();
    const reservations = [...state.adminData.reservations].sort((a, b) => {
      const order = { pending: 0, confirmed: 1, cancelled: 2 };
      const diff = (order[a.status] ?? 3) - (order[b.status] ?? 3);
      return diff !== 0 ? diff : String(b.createdAt).localeCompare(String(a.createdAt));
    });
    const customers = [...state.adminData.customers].sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    );
    const activeCount = reservations.filter((r) => r.status === 'pending' || r.status === 'confirmed').length;
    const pendingCount = reservations.filter((r) => r.status === 'pending').length;
    const cancelledCount = reservations.filter((r) => r.status === 'cancelled').length;

    const stats = [
      [t('admin.statCustomers'), customers.length],
      [t('admin.statActive'), activeCount],
      [t('admin.statPending'), pendingCount],
      [t('admin.statCancelled'), cancelledCount]
    ]
      .map(
        ([label, value]) => `<div class="stat-card"><span class="stat-value">${pad2(value)}</span><span class="stat-label">${esc(label)}</span></div>`
      )
      .join('');

    const bookingsHtml = reservations.length
      ? `<div class="admin-bookings">${reservations.map(renderAdminBooking).join('')}</div>`
      : `<p class="empty-note">${esc(t('admin.noBookings'))}</p>`;
    const customersHtml = customers.length
      ? `<div class="admin-customers">${customers.map(renderAdminCustomer).join('')}</div>`
      : `<p class="empty-note">${esc(t('admin.noCustomers'))}</p>`;

    return `<div class="admin-page">
      <header class="admin-bar">
        <div class="admin-bar-left">
          ${brandMarkup('admin-brand')}
          <span class="admin-bar-tag">${esc(t('common.adminPanel'))}</span>
        </div>
        <div class="admin-bar-right">
          ${langSwitch()}
          <a class="admin-back" href="/" target="_blank" rel="noopener">${esc(t('admin.backSite'))} <span aria-hidden="true">↗</span></a>
          <button type="button" class="link-btn" data-action="logout">${esc(t('common.signOut'))}</button>
        </div>
      </header>
      <main class="admin-main">
        <div class="admin-title-row">
          <div>
            <p class="admin-kicker">${esc(t('common.adminPanel'))}</p>
            <h1>${esc(t('admin.title'))}</h1>
          </div>
        </div>
        <div id="adminMsg" class="admin-flash-slot">${renderAdminMsg()}</div>
        <section class="admin-stats" aria-label="${esc(t('admin.overview'))}">${stats}</section>
        <section class="admin-section" id="bookings-admin">
          <div class="admin-sec-head"><h2>${esc(t('admin.bookings'))}</h2><span class="admin-count">${reservations.length}</span></div>
          ${bookingsHtml}
        </section>
        <section class="admin-section" id="customers-admin">
          <div class="admin-sec-head"><h2>${esc(t('admin.customers'))}</h2><span class="admin-count">${customers.length}</span></div>
          ${customersHtml}
        </section>
        ${renderAdminGallery()}
      </main>
    </div>`;
  }

  // ---------- render ----------

  function render() {
    document.documentElement.lang = lang;
    const app = document.getElementById('app');
    if (!app) return;
    let html = '';
    if (state.route === 'statue') {
      document.title = 'Veronica Tattoo';
      html = renderStatue();
      document.body.className = 'route-statue';
    } else if (state.route === 'home') {
      document.title = 'Veronica Tattoo — Versions';
      html = renderChooser();
      document.body.className = 'route-home';
    } else if (state.route === 'admin') {
      document.title = `Studio Admin — Veronica Tattoo`;
      html = state.me.admin ? renderAdminDashboard() : renderAdminLogin();
      document.body.className = `route-admin${state.me.admin ? ' admin-authed' : ''}`;
    } else {
      const theme = THEMES[state.route];
      document.title = `Veronica Tattoo — ${theme.name}`;
      html = renderSite(theme);
      document.body.className = `route-site theme-${theme.key}`;
    }
    app.innerHTML = html;
    document.body.classList.toggle('lb-open', state.lightbox != null);
  }

  function syncLightbox() {
    const root = document.getElementById('lightboxRoot');
    if (!root) return;
    root.innerHTML = renderLightbox();
    document.body.classList.toggle('lb-open', state.lightbox != null);
    if (state.lightbox != null) {
      const close = root.querySelector('.lb-close');
      if (close) close.focus({ preventScroll: true });
    } else if (state.lastFocusIndex != null) {
      const trigger = document.querySelector(`.gallery-item[data-index="${state.lastFocusIndex}"]`);
      if (trigger) trigger.focus({ preventScroll: true });
    }
  }

  function setLightbox(index) {
    if (index == null || index < 0 || index >= SLOT_COUNT) {
      state.lightbox = null;
    } else {
      state.lightbox = index;
      state.lastFocusIndex = index;
    }
    syncLightbox();
  }

  function stepLightbox(direction) {
    if (state.lightbox == null) return;
    const next = (state.lightbox + direction + SLOT_COUNT) % SLOT_COUNT;
    state.lightbox = next;
    state.lastFocusIndex = next;
    syncLightbox();
  }

  // ---------- actions ----------

  async function submitAuth(formData) {
    if (state.busy === 'auth') return;
    const tab = state.authTab;
    state.authDraft = { name: String(formData.get('name') || ''), email: String(formData.get('email') || '') };
    state.authMsg = null;
    state.flash = null;
    state.busy = 'auth';
    render();
    try {
      const payload =
        tab === 'register'
          ? { name: formData.get('name'), email: formData.get('email'), password: formData.get('password') }
          : { email: formData.get('email'), password: formData.get('password') };
      await api(tab === 'register' ? '/api/register' : '/api/login', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.authDraft = { name: '', email: '' };
      state.authTab = 'login';
      state.bookingDraft = blankBooking();
      state.bookingMsg = null;
      state.busy = null;
      await refreshMe();
      state.flash = null;
    } catch (err) {
      state.busy = null;
      state.authMsg = { type: 'error', text: errText(err) };
    }
    render();
  }

  async function submitBooking(formData) {
    if (state.busy === 'booking') return;
    state.bookingDraft = {
      date: String(formData.get('date') || ''),
      time: String(formData.get('time') || ''),
      placement: String(formData.get('placement') || ''),
      style: String(formData.get('style') || ''),
      size: String(formData.get('size') || ''),
      notes: String(formData.get('notes') || '')
    };
    state.bookingMsg = null;
    state.flash = null;
    state.busy = 'booking';
    render();
    try {
      await api('/api/reservations', { method: 'POST', body: JSON.stringify(state.bookingDraft) });
      state.bookingDraft = blankBooking();
      state.busy = null;
      await refreshMe();
      state.bookingMsg = { type: 'ok', text: t('account.bookingSent') };
    } catch (err) {
      state.busy = null;
      state.bookingMsg = { type: 'error', text: errText(err) };
    }
    render();
  }

  async function submitAdminLogin(formData) {
    if (state.busy === 'adminLogin') return;
    state.adminDraft = { email: String(formData.get('email') || '') };
    state.adminMsg = null;
    state.busy = 'adminLogin';
    render();
    try {
      await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: formData.get('email'), password: formData.get('password') })
      });
      state.busy = null;
      state.adminDraft = { email: '' };
      await refreshMe();
    } catch (err) {
      state.busy = null;
      state.adminMsg = { type: 'error', text: errText(err) };
    }
    render();
  }

  async function doLogout() {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {
      // Clear local state even if the request fails.
    }
    state.authDraft = { name: '', email: '' };
    state.bookingDraft = blankBooking();
    state.authMsg = null;
    state.bookingMsg = null;
    state.flash = null;
    state.adminMsg = null;
    state.adminDraft = { email: '' };
    state.pendingBulkFiles = [];
    state.lightbox = null;
    await refreshMe();
    render();
  }

  async function cancelOwnBooking(id) {
    if (state.customerBusyId) return;
    if (!window.confirm(t('account.confirmCancel'))) return;
    state.customerBusyId = id;
    state.flash = null;
    state.bookingMsg = null;
    render();
    try {
      await api(`/api/reservations/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      await refreshMe();
      state.flash = { type: 'ok', text: t('account.bookingCancelled') };
    } catch (err) {
      state.flash = { type: 'error', text: errText(err) };
    }
    state.customerBusyId = null;
    render();
  }

  async function adminAction(kind, id, name) {
    if (state.adminBusyId) return;
    let confirmText = null;
    if (kind === 'cancel') confirmText = t('admin.confirmCancelAdmin');
    if (kind === 'delete') confirmText = t('admin.deleteConfirm');
    if (kind === 'block') confirmText = t('admin.confirmBlock', { name: name || '' });
    if (confirmText && !window.confirm(confirmText)) return;

    let url;
    let method = 'POST';
    if (kind === 'confirm') url = `/api/admin/reservations/${encodeURIComponent(id)}/confirm`;
    else if (kind === 'cancel') url = `/api/admin/reservations/${encodeURIComponent(id)}/cancel`;
    else if (kind === 'delete') {
      url = `/api/admin/reservations/${encodeURIComponent(id)}`;
      method = 'DELETE';
    } else if (kind === 'block') url = `/api/admin/customers/${encodeURIComponent(id)}/block`;
    else url = `/api/admin/customers/${encodeURIComponent(id)}/unblock`;

    state.adminBusyId = id;
    state.adminMsg = null;
    render();
    try {
      await api(url, { method });
      await refreshAdmin();
      if (kind === 'confirm') state.adminMsg = { type: 'ok', text: t('admin.confirmedDone') };
      else if (kind === 'cancel') state.adminMsg = { type: 'ok', text: t('admin.cancelledDone') };
      else if (kind === 'delete') state.adminMsg = { type: 'ok', text: t('admin.deletedDone') };
      else if (kind === 'block') state.adminMsg = { type: 'ok', text: t('admin.blockedDone', { name: name || '' }) };
      else state.adminMsg = { type: 'ok', text: t('admin.unblockedDone', { name: name || '' }) };
    } catch (err) {
      state.adminMsg = { type: 'error', text: errText(err) };
    }
    state.adminBusyId = null;
    render();
  }

  // ---------- gallery import ----------

  async function fileToJpeg(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type || '')) {
      const err = new Error('invalid_image');
      err.code = 'invalid_image';
      throw err;
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      const err = new Error('encode_failed');
      err.code = 'encode_failed';
      throw err;
    }
    const maxSide = 2400;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#111111';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    if (bitmap.close) bitmap.close();
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('encode_failed'))), 'image/jpeg', 0.9);
    }).catch(() => {
      const err = new Error('encode_failed');
      err.code = 'encode_failed';
      throw err;
    });
    if (blob.size > 12 * 1024 * 1024) {
      const err = new Error('too_big_image');
      err.code = 'too_big_image';
      throw err;
    }
    return blob;
  }

  async function uploadSlot(slot, file) {
    const blob = await fileToJpeg(file);
    let response;
    try {
      response = await fetch(`/api/admin/images/${slot}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'image/jpeg' },
        body: blob
      });
    } catch {
      const err = new Error('network');
      err.code = 'network';
      throw err;
    }
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    if (!response.ok) {
      const err = new Error(data.error || 'generic');
      err.code = data.error || 'generic';
      err.status = response.status;
      throw err;
    }
    return data;
  }

  async function importSingleSlot(slot, file) {
    if (state.busy === 'upload') return;
    state.busy = 'upload';
    state.adminMsg = null;
    render();
    try {
      await uploadSlot(slot, file);
      await loadGallery();
      state.adminMsg = { type: 'ok', text: t('admin.importedOne', { n: slot }) };
    } catch (err) {
      state.adminMsg = { type: 'error', text: t('admin.importFailed', { error: errText(err) }) };
    }
    state.busy = null;
    render();
  }

  async function importBulk() {
    if (state.busy === 'upload') return;
    const files = Array.from(state.pendingBulkFiles || []).filter((file) => file && /^image\//i.test(file.type || ''));
    if (!files.length) {
      state.adminMsg = { type: 'error', text: t('admin.chooseFiles') };
      render();
      return;
    }
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    const batch = files.slice(0, SLOT_COUNT);

    state.busy = 'upload';
    state.adminMsg = null;
    render();
    let imported = 0;
    let failed = null;
    for (let i = 0; i < batch.length; i += 1) {
      state.adminMsg = { type: 'info', text: t('admin.importing', { n: i + 1 }) };
      const slot = document.getElementById('adminMsg');
      if (slot) slot.innerHTML = renderAdminMsg();
      try {
        await uploadSlot(i + 1, batch[i]);
        imported += 1;
      } catch (err) {
        failed = err;
        break;
      }
    }
    state.busy = null;
    state.pendingBulkFiles = [];
    await loadGallery();
    if (failed) state.adminMsg = { type: 'error', text: t('admin.importFailed', { error: errText(failed) }) };
    else state.adminMsg = { type: 'ok', text: t('admin.importDone', { count: imported }) };
    render();
  }

  // ---------- events ----------

  document.addEventListener('click', (event) => {
    const header = event.target.closest('.st-header');
    if (header) {
      const navToggle = event.target.closest('[data-action="toggle-nav"]');
      if (navToggle) {
        state.navOpen = !state.navOpen;
        render();
        const moved = document.querySelector('[data-action="toggle-nav"]');
        if (moved) moved.focus({ preventScroll: true });
        return;
      }
      if (state.navOpen && event.target.closest('a')) {
        state.navOpen = false;
        header.classList.remove('nav-open');
        const btn = header.querySelector('[data-action="toggle-nav"]');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
    }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;

    if (action === 'lightbox-backdrop') {
      if (event.target === target) {
        state.lightbox = null;
        syncLightbox();
      }
      return;
    }
    if (action === 'open-lightbox') {
      event.preventDefault();
      setLightbox(Number(target.dataset.index));
      return;
    }
    if (action === 'lb-close') {
      state.lightbox = null;
      syncLightbox();
      return;
    }
    if (action === 'lb-prev') {
      stepLightbox(-1);
      return;
    }
    if (action === 'lb-next') {
      stepLightbox(1);
      return;
    }
    if (action === 'switch-lang') {
      lang = lang === 'en' ? 'ka' : 'en';
      state.lang = lang;
      state.navOpen = false;
      localStorage.setItem('vt_lang', lang);
      render();
      return;
    }
    if (action === 'auth-tab') {
      state.authTab = target.dataset.tab === 'register' ? 'register' : 'login';
      state.authMsg = null;
      render();
      const email = document.getElementById('authEmail');
      if (email) email.focus({ preventScroll: true });
      return;
    }
    if (action === 'logout') {
      doLogout();
      return;
    }
    if (action === 'cancel-booking') {
      cancelOwnBooking(target.dataset.id);
      return;
    }
    if (action === 'admin-confirm') {
      adminAction('confirm', target.dataset.id);
      return;
    }
    if (action === 'admin-cancel') {
      adminAction('cancel', target.dataset.id);
      return;
    }
    if (action === 'admin-delete') {
      adminAction('delete', target.dataset.id);
      return;
    }
    if (action === 'admin-block') {
      adminAction('block', target.dataset.id, target.dataset.name);
      return;
    }
    if (action === 'admin-unblock') {
      adminAction('unblock', target.dataset.id, target.dataset.name);
      return;
    }
    if (action === 'import-bulk') {
      importBulk();
    }
  });

  document.addEventListener('submit', (event) => {
    const form = event.target;
    if (!form || !form.id) return;
    if (form.id === 'authForm') {
      event.preventDefault();
      submitAuth(new FormData(form));
    } else if (form.id === 'bookingForm') {
      event.preventDefault();
      submitBooking(new FormData(form));
    } else if (form.id === 'adminLoginForm') {
      event.preventDefault();
      submitAdminLogin(new FormData(form));
    }
  });

  document.addEventListener('change', (event) => {
    const target = event.target;
    if (!target) return;
    if (target.id === 'bulkUploadInput') {
      state.pendingBulkFiles = Array.from(target.files || []);
      const count = document.getElementById('bulkCount');
      if (count) {
        count.textContent = state.pendingBulkFiles.length
          ? t('admin.filesSelected', { count: state.pendingBulkFiles.length })
          : '';
      }
      return;
    }
    if (target.matches && target.matches('[data-slot-upload]')) {
      const file = target.files && target.files[0];
      if (file) importSingleSlot(Number(target.dataset.slotUpload), file);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (state.lightbox == null) {
      if (event.key === 'Escape' && state.navOpen) {
        state.navOpen = false;
        const header = document.querySelector('.st-header');
        if (header) header.classList.remove('nav-open');
        const btn = document.querySelector('[data-action="toggle-nav"]');
        if (btn) {
          btn.setAttribute('aria-expanded', 'false');
          btn.focus({ preventScroll: true });
        }
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      state.lightbox = null;
      syncLightbox();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepLightbox(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepLightbox(1);
    }
  });

  // If an imported file is damaged or cannot decode, fade it and show a neutral fallback background.
  document.addEventListener(
    'error',
    (event) => {
      const target = event.target;
      if (target && target.tagName === 'IMG') {
        const holder = target.closest('.gallery-media, .hero-media, .lb-media, .admin-thumb');
        if (holder) holder.classList.add('img-broken');
      }
    },
    true
  );

  window.addEventListener('popstate', async () => {
    setRoute();
    state.lightbox = null;
    state.authMsg = null;
    state.bookingMsg = null;
    state.adminMsg = null;
    await Promise.all([loadGallery(), refreshMe()]);
    render();
  });

  // ---------- boot ----------

  async function boot() {
    setRoute();
    await Promise.all([loadGallery(), refreshMe()]);
    state.ready = true;
    render();
  }

  boot();
})();
/* black-tear-v4: scroll bleeding + remove 3 arm pictures t8 t11 t12 */
(()=>{const hide=()=>{document.querySelectorAll('img').forEach(i=>{if(/images\/t(8|11|12)\.jpg/.test(i.getAttribute('src')||'')){const b=i.closest('button')||i.parentElement;if(b)b.remove()}})};const tears=()=>{const s=document.querySelector('.st-hero-stage');if(s&&!s.querySelector('.black-tear')){['left','right'].forEach(c=>{const d=document.createElement('div');d.className='black-tear '+c;s.appendChild(d)})}if(s){const p=Math.min(1,Math.max(0,window.scrollY/300));s.style.setProperty('--tear',p.toFixed(3))}};addEventListener('scroll',tears,{passive:true});setInterval(()=>{hide();tears()},250);hide();tears()})();

/* approved realistic frame sequence: clean eyes cheek jaw neck, scroll crossfade + remove arm pictures */
(()=>{const srcs=['images/statue.jpg','images/media-generation-photorealistic-edit-exact-stat-0-d0ad17d6-bc45-4a3a-8126-5ea269285d5a.webp','images/media-generation-photorealistic-edit-exact-stat-0-a9226b37-b95c-41ff-bff1-cf4a207fb637.webp','images/media-generation-photorealistic-edit-exact-stat-0-6dbf14e3-d0d8-47cc-9e08-4757b1e8f602.webp','images/media-generation-edit-exact-image-keep-realisti-0-3a28c391-3bf6-473f-9f17-0255eb6970ac.webp'];let cur=0,target=0,raf=0;const hide=()=>{document.querySelectorAll('img').forEach(i=>{if(/images\/t(8|11|12)\.jpg/.test(i.getAttribute('src')||'')){const b=i.closest('button')||i.parentElement;if(b)b.remove()}})};const make=(host,cls)=>{if(!host||host.querySelector('.statue-frames'))return;const d=document.createElement('div');d.className='statue-frames '+cls;d.setAttribute('aria-hidden','true');d.innerHTML=srcs.map(s=>'<img src="'+s+'" alt="">').join('');host.appendChild(d)};const build=()=>{document.querySelectorAll('.black-tear').forEach(e=>e.remove());make(document.querySelector('.st-hero-stage'),'');make(document.querySelector('.st-m-hero'),'statue-frames-m')};const draw=()=>{cur+=(target-cur)*0.16;if(Math.abs(target-cur)<0.001)cur=target;const x=cur*4;document.querySelectorAll('.statue-frames').forEach(d=>{[...d.querySelectorAll('img')].forEach((im,i)=>{im.style.opacity=i===0?1:Math.min(1,Math.max(0,x-(i-1)))})});raf=cur!==target?requestAnimationFrame(draw):0};const on=()=>{target=Math.min(1,Math.max(0,window.scrollY/Math.max(380,window.innerHeight*0.66)));if(!raf)raf=requestAnimationFrame(draw)};addEventListener('scroll',on,{passive:true});addEventListener('resize',on);setInterval(()=>{hide();build()},300);hide();build();on()})();

/* combined admin gallery add/delete/replace + logo glow */
(()=>{const api=(p,o)=>fetch(p,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o||{}));const slotOf=img=>{const m=(img.getAttribute('src')||'').match(/t(\d+)\.jpg/);return m?Number(m[1]):null};const fileToData=f=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(f)});let admin=false,deleted=[8,11,12];const refresh=async()=>{try{const r=await api('/api/gallery');const j=await r.json();if(Array.isArray(j.deleted))deleted=j.deleted;const me=await api('/api/me');const mj=await me.json().catch(()=>({}));admin=!!(mj.user&&mj.user.admin)}catch(e){}build()};const build=()=>{const stage=document.querySelector('.st-hero-stage');if(stage&&!stage.querySelector('.logo-glow')){const g=document.createElement('div');g.className='logo-glow';stage.appendChild(g)}const grid=document.querySelector('.st-gallery-grid');if(!grid)return;grid.querySelectorAll('.st-gallery-item,button').forEach(el=>{const img=el.querySelector('img');if(!img)return;const s=slotOf(img);if(s&&deleted.includes(s)){el.remove();return}if(admin&&s&&!el.querySelector('.admin-del')){el.style.position='relative';const d=document.createElement('button');d.className='admin-del';d.textContent='×';d.title='Delete picture';d.onclick=async e=>{e.preventDefault();e.stopPropagation();if(!confirm('Delete this picture?'))return;await api('/api/admin/gallery-delete',{method:'POST',body:JSON.stringify({slot:s})});location.reload()};const rep=document.createElement('button');rep.className='admin-rep';rep.textContent='REPLACE';rep.onclick=e=>{e.preventDefault();e.stopPropagation();pick(async f=>{const dataUrl=await fileToData(f);await api('/api/admin/gallery/'+s,{method:'PUT',body:JSON.stringify({image:dataUrl})});location.reload()})};el.appendChild(d);el.appendChild(rep)}});if(admin&&!document.querySelector('.admin-gal-bar')){const bar=document.createElement('div');bar.className='admin-gal-bar';bar.innerHTML='<button class="admin-add">＋ ADD PICTURE</button>';grid.parentElement.insertBefore(bar,grid);bar.querySelector('button').onclick=()=>pick(async f=>{const free=[8,11,12,1,2,3,4,5,6,7,9,10,13].find(s=>deleted.includes(s));if(!free){alert('Gallery full');return}const dataUrl=await fileToData(f);await api('/api/admin/gallery/'+free,{method:'PUT',body:JSON.stringify({image:dataUrl})});await api('/api/admin/gallery-add',{method:'POST',body:JSON.stringify({slot:free})});location.reload()})}};const pick=cb=>{const i=document.createElement('input');i.type='file';i.accept='image/*';i.onchange=()=>{if(i.files[0])cb(i.files[0])};i.click()};setInterval(build,600);refresh()})();

/* v2 gallery correct selectors, deleted slots, admin spans, reset link */
(()=>{let deleted=[8,11,12],admin=false;const api=(p,o)=>fetch(p,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},o||{}));const slot=el=>{const m=(el.getAttribute('aria-label')||'').match(/(\d+)/);return m?Number(m[1]):null};const pick=cb=>{const i=document.createElement('input');i.type='file';i.accept='image/*';i.onchange=()=>i.files[0]&&cb(i.files[0]);i.click()};const data=f=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(f)});const build=()=>{document.querySelectorAll('.gallery-item,.st-work-item,button[aria-label^="Open image"]').forEach(el=>{const s=slot(el);if(s&&deleted.includes(s)){el.remove();return}if(admin&&s&&el.classList.contains('gallery-item')&&!el.querySelector('.admin-del')){el.style.position='relative';const d=document.createElement('span');d.className='admin-del';d.textContent='×';d.onclick=async e=>{e.preventDefault();e.stopPropagation();if(confirm('Delete this picture?')){await api('/api/admin/gallery-delete',{method:'POST',body:JSON.stringify({slot:s})});location.reload()}};const r=document.createElement('span');r.className='admin-rep';r.textContent='REPLACE';r.onclick=e=>{e.preventDefault();e.stopPropagation();pick(async f=>{await api('/api/admin/gallery/'+s,{method:'PUT',body:JSON.stringify({image:await data(f)})});location.reload()})};el.append(d,r)}});const grid=document.querySelector('.gallery-grid.st-gallery');if(admin&&grid&&!document.querySelector('.admin-gal-bar')){const bar=document.createElement('div');bar.className='admin-gal-bar';bar.innerHTML='<button class="admin-add">＋ ADD PICTURE</button>';grid.parentElement.insertBefore(bar,grid);bar.querySelector('button').onclick=()=>pick(async f=>{const free=deleted[0];if(!free)return alert('Gallery full');await api('/api/admin/gallery/'+free,{method:'PUT',body:JSON.stringify({image:await data(f)})});await api('/api/admin/gallery-add',{method:'POST',body:JSON.stringify({slot:free})});location.reload()})}document.querySelectorAll('a,button').forEach(el=>{if(/ADMIN/i.test(el.textContent)&&!document.querySelector('.reset-link')){}})};(async()=>{try{const j=await(await api('/api/gallery')).json();if(Array.isArray(j.deleted))deleted=j.deleted;const m=await(await api('/api/me')).json();admin=!!(m.user&&m.user.admin)}catch(e){}build()})();setInterval(build,700)})();

/* v3 bleed overlay visible + admin correct endpoints + password reset UI */
(()=>{const srcs=['/images/statue.jpg','/images/media-generation-photorealistic-edit-exact-stat-0-d0ad17d6-bc45-4a3a-8126-5ea269285d5a.webp','/images/media-generation-photorealistic-edit-exact-stat-0-a9226b37-b95c-41ff-bff1-cf4a207fb637.webp','/images/media-generation-photorealistic-edit-exact-stat-0-6dbf14e3-d0d8-47cc-9e08-4757b1e8f602.webp','/images/media-generation-edit-exact-image-keep-realisti-0-3a28c391-3bf6-473f-9f17-0255eb6970ac.webp'];let imgs=[];const build=()=>{const host=document.querySelector('.st-hero-stage');if(host&&!host.querySelector('.bleed-frames')){const d=document.createElement('div');d.className='bleed-frames';d.style.cssText='position:absolute;left:0;top:8%;width:27%;aspect-ratio:490/438;z-index:4;pointer-events:none;-webkit-mask-image:radial-gradient(ellipse 72% 78% at 50% 45%,#000 58%,transparent 98%);mask-image:radial-gradient(ellipse 72% 78% at 50% 45%,#000 58%,transparent 98%)';imgs=srcs.map((s,i)=>{const im=document.createElement('img');im.src=s;im.alt='';im.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:'+(i?0:1);d.appendChild(im);return im});host.appendChild(d)}const form=document.querySelector('#adminLoginForm');if(form&&!document.querySelector('.reset-btn')){const b=document.createElement('button');b.type='button';b.className='reset-btn btn btn-ghost btn-wide';b.textContent='FORGOT PASSWORD — EMAIL CODE';b.style.marginTop='12px';b.onclick=async()=>{const r=await fetch('/api/admin/reset-request',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});const j=await r.json().catch(()=>({}));if(!r.ok){alert(j.error==='email_not_configured'?'Email reset is not configured yet. Set ADMIN_PASSWORD in Cloudflare or add RESEND_API_KEY.':'Reset failed');return}const code=prompt('Enter the 6-digit code sent to the admin email');if(!code)return;const pw=prompt('Enter new admin password (min 8 characters)');if(!pw)return;const r2=await fetch('/api/admin/reset',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({code,password:pw})});alert(r2.ok?'Password reset. Sign in with the new password.':'Reset code invalid or expired')};form.appendChild(b)}};const upd=()=>{if(!imgs.length)return;const p=Math.min(1,Math.max(0,scrollY/700))*4;imgs.forEach((im,i)=>{im.style.opacity=String(Math.max(0,1-Math.abs(p-i)))})};addEventListener('scroll',()=>requestAnimationFrame(upd),{passive:true});setInterval(()=>{build();upd()},600);build()})();
(()=>{let deleted=[8,11,12],admin=false;const slot=el=>{const m=(el.getAttribute('aria-label')||'').match(/(\d+)/);return m?Number(m[1]):null};const pick=cb=>{const i=document.createElement('input');i.type='file';i.accept='image/*';i.onchange=()=>i.files[0]&&cb(i.files[0]);i.click()};const upload=async(s,f)=>{const bmp=await createImageBitmap(f);const c=document.createElement('canvas');const sc=Math.min(1,2400/Math.max(bmp.width,bmp.height));c.width=bmp.width*sc;c.height=bmp.height*sc;c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));await fetch('/api/admin/images/'+s,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'image/jpeg'},body:blob})};const build=()=>{document.querySelectorAll('.gallery-item').forEach(el=>{const s=slot(el);if(s&&deleted.includes(s)){el.remove();return}if(admin&&s&&!el.querySelector('.admin-del3')){el.style.position='relative';const d=document.createElement('span');d.className='admin-del admin-del3';d.textContent='×';d.onclick=async e=>{e.preventDefault();e.stopPropagation();if(confirm('Delete this picture?')){await fetch('/api/admin/gallery-delete',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot:s})});location.reload()}};const r=document.createElement('span');r.className='admin-rep';r.textContent='REPLACE';r.onclick=e=>{e.preventDefault();e.stopPropagation();pick(async f=>{await upload(s,f);location.reload()})};el.append(d,r)}});const grid=document.querySelector('.gallery-grid.st-gallery');if(admin&&grid&&!document.querySelector('.admin-gal-bar3')){const bar=document.createElement('div');bar.className='admin-gal-bar admin-gal-bar3';bar.innerHTML='<button class="admin-add">＋ ADD PICTURE</button>';grid.parentElement.insertBefore(bar,grid);bar.querySelector('button').onclick=()=>pick(async f=>{const free=deleted[0];if(!free)return alert('Gallery full');await upload(free,f);await fetch('/api/admin/gallery-add',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot:free})});location.reload()})}};(async()=>{try{const j=await(await fetch('/api/gallery',{credentials:'same-origin'})).json();if(Array.isArray(j.deleted))deleted=j.deleted;const m=await(await fetch('/api/me',{credentials:'same-origin'})).json();admin=!!m.admin}catch(e){}build()})();setInterval(build,700)})();

/* v4 ONE statue only: remove old overlays, adjacent crossfade, rAF, no interval */
(()=>{const srcs=['/images/statue.jpg','/images/media-generation-photorealistic-edit-exact-stat-0-d0ad17d6-bc45-4a3a-8126-5ea269285d5a.webp','/images/media-generation-photorealistic-edit-exact-stat-0-a9226b37-b95c-41ff-bff1-cf4a207fb637.webp','/images/media-generation-photorealistic-edit-exact-stat-0-6dbf14e3-d0d8-47cc-9e08-4757b1e8f602.webp','/images/media-generation-edit-exact-image-keep-realisti-0-3a28c391-3bf6-473f-9f17-0255eb6970ac.webp'];let imgs=[],tick=false;const build=()=>{document.querySelectorAll('.statue-frames,.bleed-frames').forEach(e=>e.remove());const host=document.querySelector('.st-hero-stage');if(!host||host.querySelector('.single-statue'))return;const d=document.createElement('div');d.className='single-statue';imgs=srcs.map(s=>{const im=new Image();im.src=s;im.alt='';im.decoding='async';d.appendChild(im);return im});host.appendChild(d);upd()};const upd=()=>{tick=false;if(!imgs.length)return;const p=Math.min(4,Math.max(0,scrollY/520*4));const a=Math.min(3,Math.floor(p)),f=p-a;imgs.forEach((im,i)=>{im.style.opacity=i===a?'1':(i===a+1?String(f):'0')});if(p>=4)imgs[4].style.opacity='1'};addEventListener('scroll',()=>{if(!tick){tick=true;requestAnimationFrame(upd)}},{passive:true});new MutationObserver(build).observe(document.body,{childList:true,subtree:true});build()})();

/* glow ONLY logo hover/touch */
(()=>{const build=()=>{const h=document.querySelector('.st-hero-stage');if(!h||h.querySelector('.logo-hit'))return;const d=document.createElement('div');d.className='logo-hit';d.setAttribute('aria-label','VERONICA logo');const on=()=>h.classList.add('glow-on'),off=()=>h.classList.remove('glow-on');d.addEventListener('mouseenter',on);d.addEventListener('mouseleave',off);d.addEventListener('touchstart',on,{passive:true});d.addEventListener('touchend',()=>setTimeout(off,900),{passive:true});h.appendChild(d)};new MutationObserver(build).observe(document.body,{childList:true,subtree:true});build()})();

/* v5 bleed completes while face visible, reverse */
(()=>{let tick=false;const upd=()=>{tick=false;const imgs=document.querySelectorAll('.single-statue img');if(!imgs.length)return;const p=Math.min(4,Math.max(0,scrollY/190*4));const a=Math.min(3,Math.floor(p)),f=p-a;imgs.forEach((im,i)=>{im.style.opacity=i===a?'1':(i===a+1?String(f):'0')});if(p>=4)imgs[4].style.opacity='1'};addEventListener('scroll',()=>{if(!tick){tick=true;requestAnimationFrame(upd)}},{passive:true})})();
