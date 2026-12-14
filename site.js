/* =========================================================================
   site.js : the ONE script for the public website.
   TABLE OF CONTENTS (search for the number to jump to a section)
     1  Paths and small helpers
     2  Icons + shared templates (top bar, header, footer, cards)  <- edit shared HTML here
     3  API (sample data or Google Apps Script)
     4  Settings -> page
     5  Card renderers
     6  Home page
     7  Other pages: about, services, posts, gallery (lightbox), videos, contact
     8  Start-up
   ========================================================================= */
(function () {
  'use strict';
  var cfg = window.APP_CONFIG;
  var Site = { settings: {}, pages: {} };
  window.Site = Site;

  /* ======================= 1. PATHS AND HELPERS ======================= */
  // Site root, worked out from this script's own URL. This is what makes the
  // site work at the domain root, in a GitHub /repo-name/ folder, and in /admin/.
  var BASE = document.currentScript.src.replace(/site\.js.*$/, '');
  function url(path) { return BASE + String(path).replace(/^\//, ''); }

  // Only allow http(s), mailto and tel links. Blocks javascript: URLs (XSS).
  function safeUrl(value) {
    var v = value ? String(value).trim() : '';
    return /^(https?:|mailto:|tel:)/i.test(v) ? v : '';
  }

  function byId(id) { return document.getElementById(id); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function field(node, name) { return node.querySelector('[data-field="' + name + '"]'); }
  function setText(el, value) { if (el) el.textContent = value == null ? '' : String(value); }   // textContent = XSS-safe

  function formatDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(d);
  }

  // Empty / error message inside a container
  function showState(box, kind, text) {
    box.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'state state--' + kind;
    p.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    p.textContent = text;
    box.appendChild(p);
  }

  // Grey loading placeholders while data is being fetched
  function showSkeletons(box, count) {
    box.innerHTML = '';
    for (var i = 0; i < count; i++) {
      var s = document.createElement('div');
      s.className = 'skeleton';
      s.setAttribute('aria-hidden', 'true');
      box.appendChild(s);
    }
  }

  /* ======================= 2. ICONS, DEFAULTS, TEMPLATES ===============
     Icons are small inline SVG drawings (no extra files to download). ic('name') returns one.
     Header, top bar, footer and cards are written ONCE here and reused on every page.
     data-href  -> converted to a correct link by fixLinks()      data-src   -> same, for images
     data-field -> filled by the renderers in section 5            data-setting -> filled from Settings   */
  var DEFAULT_NAME = 'Authentic International';

  // Verified company details. They show until the admin fills in Settings, and whenever a Settings value is empty.
  var FALLBACKS = { phone: '01842-164496', address: 'H-266, Sandertak, Kawla, Dokshin Khan, Dhaka - 1229' };

  // Shown when no service is published yet (the admin's own services replace them automatically)
  var DEFAULT_SERVICES = [
    { title: 'Air Ticketing', tagline: 'Best Fare, Best Service', description: 'Flight booking support for your domestic and international journeys.' },
    { title: 'Visa Assistance', tagline: 'Hassle-Free Process', description: 'Guidance and support with your visa application process.' },
    { title: 'Tour Packages', tagline: 'Discover More', description: 'Travel packages to help you explore new destinations.' },
    { title: 'Travel Consultancy', tagline: 'Expert Guidance', description: 'Practical advice to plan your trip with confidence.' },
    { title: 'Worker Visa Processing', tagline: 'Your Career, Our Support', description: 'Support with the paperwork for working abroad.' }
  ];

  var ICONS = {
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="m22 6-10 7L2 6"/>',
    pin: '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
    facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
    linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/>',
    youtube: '<path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"/><path d="m9.75 15.02 5.75-3.27-5.75-3.27z"/>',
    send: '<path d="m22 2-11 11"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    plane: '<path fill="currentColor" stroke="none" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z"/>',
    worker: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="m17 11 2 2 4-4"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    headset: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    star: '<path d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>'
  };
  function ic(name) {
    return '<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';
  }

  // Picks an icon from the service title (new services created in the admin get one automatically).
  function iconKey(title) {
    var s = String(title || '').toLowerCase();
    if (/worker|work visa|employment/.test(s)) return 'worker';
    if (/air|ticket|flight/.test(s)) return 'plane';
    if (/visa|passport/.test(s)) return 'globe';
    if (/tour|package|holiday|trip/.test(s)) return 'briefcase';
    if (/consult|advice|advis/.test(s)) return 'compass';
    return '';
  }
  function slug(text) { return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }

  var TEMPLATES = {
    // ---- TOP INFORMATION BAR (navy strip) + MAIN NAVIGATION (white, sticky)
    header: `
      <div class="topbar"><div class="container topbar__inner">
        <ul class="topbar__list">
          <li>${ic('phone')}<a data-setting="phone" data-href-prefix="tel:" href="tel:01842164496">01842-164496</a></li>
          <li data-show-if="email" hidden>${ic('mail')}<a data-setting="email" data-href-prefix="mailto:"></a></li>
        </ul>
        <p class="topbar__loc">${ic('pin')}<span data-setting="address_short">Dokshin Khan, Dhaka - 1229</span></p>
        <ul class="topbar__social" aria-label="Social media">
          
          <li hidden><a data-social="facebook_url" target="_blank" rel="noopener" aria-label="Facebook">${ic('facebook')}</a></li>
          <li hidden><a data-social="linkedin_url" target="_blank" rel="noopener" aria-label="LinkedIn">${ic('linkedin')}</a></li>
          <li hidden><a data-social="youtube_url" target="_blank" rel="noopener" aria-label="YouTube">${ic('youtube')}</a></li>
          <li><a class="topbar__admin" data-href="admin-login.html">${ic('shield')}Admin</a></li>
        </ul>
      </div></div>
      <header class="site-header"><div class="container site-header__inner">
        <a class="brand" data-href="index.html" aria-label="Authentic International, home">
          <img class="brand__logo" data-logo data-src="logo.png" alt="Authentic International logo" width="64" height="64">
          <span class="brand__text">
            <span class="brand__name" data-brand>Authentic International</span>
            <span class="brand__tag">Your Trusted Travel Partner</span>
          </span>
        </a>
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav">
          <span class="nav-toggle__bar"></span><span class="sr-only">Menu</span>
        </button>
        <nav class="site-nav" id="site-nav" aria-label="Main">
          <a data-nav="home"  data-href="index.html">Home</a>
          <a data-nav="about" data-href="about.html">About</a>
          <div class="has-menu">
            <a data-nav="services" data-href="services.html">Services</a>
            <button class="submenu-toggle" type="button" aria-expanded="false" aria-controls="service-menu" aria-label="Show the list of services">${ic('chevron')}</button>
            <ul class="submenu" id="service-menu">
              <li><a data-href="services.html#service-air-ticketing">Air Ticketing</a></li>
              <li><a data-href="services.html#service-visa-assistance">Visa Assistance</a></li>
              <li><a data-href="services.html#service-tour-packages">Tour Packages</a></li>
              <li><a data-href="services.html#service-travel-consultancy">Travel Consultancy</a></li>
              <li><a data-href="services.html#service-worker-visa-processing">Worker Visa Processing</a></li>
            </ul>
          </div>
          <a data-nav="posts"   data-href="posts.html">Posts</a>
          <a data-nav="gallery" data-href="gallery.html">Photos</a>
          <!-- <a data-nav="videos"  data-href="videos.html">Videos</a> -->
          <a data-nav="contact" data-href="contact.html">Contact</a>
          <a class="nav-cta" data-href="contact.html?topic=quote">${ic('send')}<span>Get a Quote</span></a>
        </nav>
      </div></header>`,

    // ---- CALL-TO-ACTION STRIP + FOOTER (navy). License number RL-2290 is written here.
    footer: `
      <section class="cta-strip" aria-label="Call us"><div class="container cta-strip__inner">
        <p class="cta-strip__slogan">${ic('plane')}<span>Travel More. Dream Bigger.</span></p>
        <span class="cta-strip__line" aria-hidden="true"></span>
        <a class="btn btn--orange" data-href-setting="phone" data-href-prefix="tel:" href="tel:01842164496">${ic('phone')}<span data-setting="phone" data-text-prefix="Call Now: ">Call Now: 01842-164496</span></a>
        <p class="cta-strip__addr">${ic('pin')}<span data-setting="address">H-266, Sandertak, Kawla, Dokshin Khan, Dhaka - 1229</span></p>
      </div></section>
      <footer class="site-footer">
        <div class="container site-footer__grid">
          <div>
            <a class="brand brand--light" data-href="index.html" aria-label="Authentic International, home">
              <img class="brand__logo" data-logo data-src="logo.png" alt="" width="64" height="64">
              <span class="brand__name" data-brand>Authentic International</span>
            </a>
            <p class="site-footer__about">A dedicated travel agency committed to providing reliable and professional travel solutions, from flight bookings to visa support.</p>
            <p class="site-footer__license">License No: RL-2290</p>
          </div>
          <div>
            <h3>Quick links</h3>
            <ul>
              <li><a data-href="index.html">Home</a></li><li><a data-href="about.html">About</a></li><li><a data-href="services.html">Services</a></li>
              <li><a data-href="posts.html">Posts</a></li><li><a data-href="gallery.html">Photos</a></li></li>
              <li><a data-href="contact.html">Contact</a></li>
            </ul>
          </div>
          <div>
            <h3>Services</h3>
            <ul>
              <li><a data-href="services.html#service-air-ticketing">Air Ticketing</a></li>
              <li><a data-href="services.html#service-visa-assistance">Visa Assistance</a></li>
              <li><a data-href="services.html#service-tour-packages">Tour Packages</a></li>
              <li><a data-href="services.html#service-travel-consultancy">Travel Consultancy</a></li>
              <li><a data-href="services.html#service-worker-visa-processing">Worker Visa Processing</a></li>
            </ul>
          </div>
          <div>
            <h3>Contact</h3>
            <ul class="footer-contact">
              <li>${ic('phone')}<a data-setting="phone" data-href-prefix="tel:" href="tel:01842164496">01842-164496</a></li>
              <li data-show-if="email" hidden>${ic('mail')}<a data-setting="email" data-href-prefix="mailto:"></a></li>
              <li>${ic('pin')}<span data-setting="address">H-266, Sandertak, Kawla, Dokshin Khan, Dhaka - 1229</span></li>
            </ul>
            <ul class="footer-social" aria-label="Social media">
              <li hidden><a data-social="facebook_url" target="_blank" rel="noopener" aria-label="Facebook">${ic('facebook')}</a></li>
              <li hidden><a data-social="linkedin_url" target="_blank" rel="noopener" aria-label="LinkedIn">${ic('linkedin')}</a></li>
              <li hidden><a data-social="youtube_url" target="_blank" rel="noopener" aria-label="YouTube">${ic('youtube')}</a></li>
            </ul>
          </div>
        </div>
        <p class="site-footer__legal container">&copy; <span data-year></span> <span data-setting="business_name">Authentic International</span>. All rights reserved. License No: RL-2290</p>
      </footer>`,

    postCard: `
      <article class="post-card">
        <header class="post-card__head">
          <span class="post-card__avatar" aria-hidden="true">AI</span>
          <div class="post-card__meta">
            <p class="post-card__author" data-field="author"></p>
            <time class="post-card__date" data-field="date"></time>
          </div>
          <span class="badge badge--featured" data-field="featured" hidden>Featured</span>
          <span class="badge" data-field="category" hidden></span>
        </header>
        <h3 class="post-card__title" data-field="title"></h3>
        <p class="post-card__caption" data-field="caption"></p>
        <div class="media-grid" data-field="media"></div>
      </article>`,

    // ---- service: full card (Services page) and compact tile (home page strip)
    serviceCard: `
      <article class="service-card">
        <div class="service-card__icon" data-field="icon" aria-hidden="true"></div>
        <h3 data-field="title"></h3>
        <p data-field="description"></p>
        <a class="text-link" data-field="link" rel="noopener" target="_blank" hidden>Learn more</a>
      </article>`,

    serviceTile: `
      <a class="svc-tile">
        <span class="svc-tile__icon" data-field="icon" aria-hidden="true"></span>
        <span class="svc-tile__text"><strong data-field="title"></strong><span data-field="sub"></span></span>
      </a>`,

    mediaCard: `
      <figure class="media-card">
        <div data-field="thumb"></div>
        <figcaption><strong data-field="title"></strong><span data-field="description"></span></figcaption>
      </figure>`
  };

  // Returns a fresh element built from a template
  function clone(name) {
    var t = document.createElement('template');
    t.innerHTML = TEMPLATES[name].trim();
    return t.content.firstElementChild;
  }

  function fixLinks() {
    $all('[data-href]').forEach(function (a) { a.setAttribute('href', url(a.getAttribute('data-href'))); });
    $all('[data-src]').forEach(function (img) { img.setAttribute('src', url(img.getAttribute('data-src'))); });
  }

  // Splits the business name into two coloured parts: first word navy, the rest orange (see .brand-a / .brand-b in style.css)
  function paintBrand(name) {
    var words = String(name || DEFAULT_NAME).trim().split(/\s+/), first = words.shift();
    $all('[data-brand]').forEach(function (el) {
      el.textContent = '';
      [[first, 'brand-a'], [words.join(' '), 'brand-b']].forEach(function (part) {
        if (!part[0]) return;
        var s = document.createElement('span'); s.className = part[1]; s.textContent = part[0]; el.appendChild(s);
      });
    });
  }

  // Fills the header/footer slots, then wires up the menus and the active link
  function renderShell() {
    $all('[data-component]').forEach(function (slot) {
      try { slot.innerHTML = TEMPLATES[slot.dataset.component]; }
      catch (err) {
        console.error('Shared component failed:', slot.dataset.component, err);
        slot.innerHTML = '<p class="component-error" role="alert">Part of this page could not load. Please refresh.</p>';
      }
    });
    fixLinks();
    paintBrand(DEFAULT_NAME);

    var page = document.body.dataset.page;
    $all('[data-nav]').forEach(function (a) {                       // active navigation state
      var on = a.dataset.nav === page;
      a.classList.toggle('is-active', on);
      if (on) a.setAttribute('aria-current', 'page');
    });

    var btn = document.querySelector('.nav-toggle'), nav = document.getElementById('site-nav');
    if (btn && nav) btn.addEventListener('click', function () {     // mobile menu
      btn.setAttribute('aria-expanded', String(nav.classList.toggle('is-open')));
    });

    var menu = document.querySelector('.has-menu'), toggle = menu && menu.querySelector('.submenu-toggle');
    if (toggle) {                                                    // Services dropdown (hover works in CSS; this is for touch + keyboard)
      var close = function () { menu.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); };
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        toggle.setAttribute('aria-expanded', String(menu.classList.toggle('is-open')));
      });
      document.addEventListener('click', function (e) { if (!menu.contains(e.target)) close(); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    }
  }

  /* ======================= 3. API ===================================== */
  // Pages call Site.api('actionName', {params}). Nothing else uses fetch().

  // ---- 3a. Sample mode (no backend needed)
  var sample = null;
  async function loadSample() {
    if (!sample) {
      var res = await fetch(url('sample-data.json'));
      if (!res.ok) throw new Error('Sample data could not be loaded.');
      sample = await res.json();
    }
    return sample;
  }
  function isLive(item) {   // same rule the server will use: published, or scheduled and due
    return item.status === 'published' || (item.status === 'scheduled' && new Date(item.publish_at) <= new Date());
  }
  function bySort(a, b) { return (a.sort_order || 0) - (b.sort_order || 0); }

  async function sampleRequest(action, p) {
    var d = await loadSample();
    var services = d.services.filter(function (s) { return s.status === 'published'; }).sort(bySort);
    var posts = d.posts.filter(isLive).sort(function (a, b) { return new Date(b.publish_at) - new Date(a.publish_at); });
    var gallery = d.gallery.filter(function (g) { return g.status === 'published'; }).sort(bySort);
    switch (action) {
      case 'getSettings': return d.settings;
      case 'getServices': return services;
      case 'getHome': return { settings: d.settings, services: services.slice(0, 6), posts: posts.slice(0, 3), media: gallery.slice(0, 6) };
      case 'getPosts':
        var page = parseInt(p.page, 10) || 1, limit = parseInt(p.limit, 10) || cfg.POSTS_PER_PAGE;
        var cats = posts.map(function (x) { return x.category; }).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
        if (p.category) posts = posts.filter(function (x) { return x.category === p.category; });
        var start = (page - 1) * limit;
        return { items: posts.slice(start, start + limit), page: page, hasMore: start + limit < posts.length, categories: cats };
      case 'getGallery':
        return gallery.filter(function (g) { return !p.kind || g.media.type === (p.kind === 'photo' ? 'image' : 'video'); });
      default: throw new Error('Unknown action: ' + action);
    }
  }

  // ---- 3b. Live mode (Google Apps Script)
  function cacheGet(key) {
    try {
      var hit = JSON.parse(sessionStorage.getItem(key));
      if (hit && Date.now() - hit.t < cfg.CACHE_SECONDS * 1000) return hit.v;
    } catch (e) { /* storage blocked: ignore */ }
    return null;
  }
  function cacheSet(key, value) {
    try { sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), v: value })); } catch (e) { /* ignore */ }
  }
  async function fetchOnce(query) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, cfg.REQUEST_TIMEOUT_MS);
    try {
      var res = await fetch(cfg.API_URL + '?' + query, { signal: ctrl.signal });
      if (!res.ok) throw new Error('Server error (' + res.status + ').');
      var json = await res.json();
      if (!json.ok) throw new Error((json.error && json.error.message) || 'Request failed.');
      return json.data;
    } finally { clearTimeout(timer); }
  }
  async function liveRequest(action, params) {
    if (!cfg.API_URL) throw new Error('API_URL is not set in config.js.');
    var query = new URLSearchParams(Object.assign({ action: action }, params)).toString();
    var key = 'ai_cache:' + query, cached = cacheGet(key);
    if (cached) return cached;
    var data;
    try { data = await fetchOnce(query); }
    catch (err) { data = await fetchOnce(query); }          // one automatic retry (cold starts are slow)
    cacheSet(key, data);
    return data;
  }

  // ---- 3c. The one public method
  Site.api = async function (action, params) {
    params = params || {};
    try { return cfg.USE_SAMPLE_DATA ? await sampleRequest(action, params) : await liveRequest(action, params); }
    catch (err) {
      throw new Error(err.name === 'AbortError' ? 'The server took too long to answer.' : (err.message || 'Network problem. Please try again.'));
    }
  };

  // ---- 3d. Sending data (POST). text/plain avoids a CORS preflight request that Apps Script cannot answer
  Site.post = async function (action, data) {
    if (cfg.USE_SAMPLE_DATA) { await new Promise(function (r) { setTimeout(r, 700); }); return { sample: true }; }
    if (!cfg.API_URL) throw new Error('API_URL is not set in config.js.');
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, cfg.REQUEST_TIMEOUT_MS);
    try {
      var res = await fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, data: data }), signal: ctrl.signal });
      var json = await res.json();
      if (!json.ok) throw new Error((json.error && json.error.message) || 'Request failed.');
      return json.data;
    } catch (err) {
      throw new Error(err.name === 'AbortError' ? 'The server took too long to answer.' : (err.message || 'Network problem. Please try again.'));
    } finally { clearTimeout(timer); }
  };

  /* ======================= 4. SETTINGS -> PAGE ========================
     data-setting="key"   puts the value into the element's text (data-text-prefix adds words before it)
     data-href-prefix     also makes it a link (mailto: / tel:)
     data-show-if="key"   element is shown only if that setting is filled in
     data-social="key"    link is shown only if that URL is set            */
  // Short form of the address for the top bar: the last two parts, e.g. "Dokshin Khan, Dhaka - 1229"
  function shortAddress(address) {
    var parts = String(address || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    return parts.slice(-2).join(', ');
  }

  function applySettings(s) {
    var m = Object.assign({}, s || {});
    Object.keys(FALLBACKS).forEach(function (k) { if (!m[k]) m[k] = FALLBACKS[k]; });   // empty Settings never blank out verified details
    m.address_short = shortAddress(m.address);
    Site.settings = m;

    $all('[data-setting]').forEach(function (el) {
      var v = m[el.dataset.setting];
      if (v == null || v === '') return;                    // keep the built-in default text
      el.textContent = (el.dataset.textPrefix || '') + v;
      if (el.dataset.hrefPrefix) el.setAttribute('href', safeUrl(el.dataset.hrefPrefix + String(v).replace(/\s/g, '')));
    });
    $all('[data-href-setting]').forEach(function (a) {      // link whose address comes from a setting (the "Call Now" button)
      var v = m[a.dataset.hrefSetting];
      if (v) a.setAttribute('href', safeUrl((a.dataset.hrefPrefix || '') + String(v).replace(/\s/g, '')));
    });
    $all('[data-show-if]').forEach(function (el) { el.hidden = !m[el.dataset.showIf]; });   // e.g. hide the email line until an email is set
    $all('[data-social]').forEach(function (a) {
      var link = safeUrl(m[a.dataset.social]);
      if (link) { a.setAttribute('href', link); a.parentElement.hidden = false; }
    });
    var labels = m.nav_labels || {};
    $all('[data-nav]').forEach(function (a) { if (labels[a.dataset.nav]) a.textContent = labels[a.dataset.nav]; });
    $all('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
    paintBrand(m.business_name || DEFAULT_NAME);

    var logo = safeUrl(m.logo_url);                         // a logo uploaded in Admin > Settings replaces logo.png
    if (logo) $all('[data-logo]').forEach(function (img) { img.src = logo; });
    var hero = safeUrl(m.hero_image_url), heroImg = byId('hero-image');   // same for the home banner image
    if (hero && heroImg) { heroImg.src = hero; heroImg.classList.add('is-custom'); }
  }

  /* ======================= 5. CARD RENDERERS ========================== */
  // Works out how to play a video link. Supports YouTube, Vimeo, Facebook, Google Drive and direct .mp4/.webm.
  // trusted = the player page always comes from the site named below (we build the address ourselves), so it needs no sandbox.
  function videoInfo(link) {
    var u = safeUrl(link), m;
    if (!u) return {};
    if ((m = u.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)))
      return { embed: 'https://www.youtube-nocookie.com/embed/' + m[1] + '?autoplay=1', thumb: 'https://img.youtube.com/vi/' + m[1] + '/hqdefault.jpg', open: u };
    if ((m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/))) return { embed: 'https://player.vimeo.com/video/' + m[1] + '?autoplay=1', open: u };
    // Google Drive links: /file/d/ID, /file/u/0/d/ID, open?id=ID, uc?id=ID
    if ((m = u.match(/(?:drive|docs)\.google\.com\/(?:file\/(?:u\/\d+\/)?d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=)([\w-]+)/)))
      return { embed: 'https://drive.google.com/file/d/' + m[1] + '/preview', open: 'https://drive.google.com/file/d/' + m[1] + '/view', trusted: true };
    var host = ''; try { host = new URL(u).hostname; } catch (e) { /* not a valid link */ }
    if (/(^|\.)facebook\.com$/i.test(host) || host === 'fb.watch')           // public Facebook / Facebook Page video: Facebook's own player
      return { embed: 'https://www.facebook.com/plugins/video.php?show_text=false&autoplay=true&href=' + encodeURIComponent(u), open: u, trusted: true, facebook: true };
    if (/\.(mp4|webm|ogg)(\?|$)/i.test(u)) return { file: u, open: u };
    return {};
  }

  // One photo/video preview box (used by posts and gallery cards)
  function mediaThumb(m) {
    var box = document.createElement('div');
    box.className = 'thumb';
    var src = safeUrl(m.thumb_url || (m.type === 'image' ? m.url : videoInfo(m.url).thumb));
    if (src) {
      var img = document.createElement('img');
      img.src = src; img.alt = m.alt || '';
      img.loading = 'lazy'; img.decoding = 'async';         // do not download until near the screen
      box.appendChild(img);
    } else { box.classList.add('thumb--empty'); }           // clean placeholder when no picture exists
    if (m.type === 'video') {
      var play = document.createElement('span');
      play.className = 'thumb__play'; play.setAttribute('aria-label', 'Video');
      box.appendChild(play);
    }
    return box;
  }

  function renderPost(post) {
    var card = clone('postCard');
    setText(field(card, 'author'), Site.settings.business_name || 'Authentic International');
    setText(field(card, 'date'), formatDate(post.publish_at));
    field(card, 'date').setAttribute('datetime', post.publish_at || '');
    if (post.is_featured) { card.classList.add('post-card--featured'); field(card, 'featured').hidden = false; }
    var cat = field(card, 'category');
    if (post.category) { setText(cat, post.category); cat.hidden = false; }
    var title = field(card, 'title');
    if (post.title) setText(title, post.title); else title.remove();
    setText(field(card, 'caption'), post.caption);

    var grid = field(card, 'media'), list = post.media || [];
    if (!list.length) { grid.remove(); return card; }
    grid.classList.add('media-grid--' + Math.min(list.length, 4));
    // Everything attached to the post, opened in the viewer (photos are shown large, videos play inside it)
    var items = list.map(function (m) { return { title: post.title || '', description: m.caption || '', media: m }; });
    list.slice(0, 4).forEach(function (m, i) {
      var thumb = mediaThumb(m), btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'thumb-btn';
      btn.setAttribute('aria-label', (m.type === 'video' ? 'Play video' : 'View photo') + (post.title ? ': ' + post.title : ''));
      btn.addEventListener('click', function () { openLightbox(items, i, btn); });
      if (i === 3 && list.length > 4) {                     // "+N more" badge on the 4th tile
        var more = document.createElement('span');
        more.className = 'thumb__more'; more.textContent = '+' + (list.length - 4);
        thumb.appendChild(more);
      }
      btn.appendChild(thumb);
      grid.appendChild(btn);
    });
    return card;
  }

  // Puts an icon into a round icon holder: a drawn icon for known services, otherwise the admin's emoji/text
  function fillIcon(el, s) {
    var key = iconKey(s.title);
    if (key) el.innerHTML = ic(key);                        // ic() output is our own fixed markup, never visitor text
    else el.textContent = s.icon || '★';
  }

  function renderService(s) {
    var card = clone('serviceCard');
    card.id = 'service-' + slug(s.title);                   // lets the Services dropdown jump straight to this card
    fillIcon(field(card, 'icon'), s);
    setText(field(card, 'title'), s.title);
    setText(field(card, 'description'), s.description);
    var link = safeUrl(s.link_url), a = field(card, 'link');
    if (link) { a.href = link; a.hidden = false; } else { a.remove(); }
    return card;
  }

  // Compact tile for the home page strip (icon, title, one short line)
  function renderServiceTile(s) {
    var tile = clone('serviceTile');
    tile.href = url('services.html#service-' + slug(s.title));
    fillIcon(field(tile, 'icon'), s);
    setText(field(tile, 'title'), s.title);
    setText(field(tile, 'sub'), s.tagline || s.description);
    return tile;
  }

  // onOpen (optional): makes the preview a real button (keyboard friendly) and calls onOpen(button)
  function renderMediaCard(item, onOpen) {
    var card = clone('mediaCard'), thumb = mediaThumb(item.media);
    if (onOpen) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'thumb-btn';
      btn.setAttribute('aria-label', (item.media.type === 'video' ? 'Play video: ' : 'View photo: ') + (item.title || ''));
      btn.appendChild(thumb);
      btn.addEventListener('click', function () { onOpen(btn); });
      thumb = btn;
    }
    field(card, 'thumb').replaceWith(thumb);
    setText(field(card, 'title'), item.title);
    setText(field(card, 'description'), item.description);
    return card;
  }

  // Fills a container with cards, or an empty message
  function fillList(box, items, renderer, emptyText) {
    box.innerHTML = '';
    if (!items || !items.length) { showState(box, 'empty', emptyText); return; }
    var frag = document.createDocumentFragment();
    items.forEach(function (it) { frag.appendChild(renderer(it)); });
    box.appendChild(frag);
  }

  // Shared tools for the page code below and in later parts
  Site.tools = { showState: showState, showSkeletons: showSkeletons, formatDate: formatDate, fillList: fillList,
                 renderPost: renderPost, renderService: renderService, renderServiceTile: renderServiceTile, renderMediaCard: renderMediaCard, applySettings: applySettings };

  /* ======================= 6. HOME PAGE ===============================
     The hero and the About block are plain HTML in index.html (edit the wording there).
     Here: the five service tiles and the latest updates.                        */
  Site.pages.home = async function () {
    var strip = byId('home-services'), posts = byId('home-posts');
    showSkeletons(strip, 5); showSkeletons(posts, 2);

    var data;
    try { data = await Site.api('getHome'); }
    catch (err) {
      console.error(err);
      applySettings({});
      fillList(strip, DEFAULT_SERVICES, renderServiceTile, '');
      showState(posts, 'error', 'We could not load the latest updates. Please refresh the page. (' + err.message + ')');
      return;
    }
    applySettings(data.settings);
    var list = data.services.length ? data.services.slice(0, 5) : DEFAULT_SERVICES;     // five tiles, as in the design
    fillList(strip, list, renderServiceTile, '');
    fillList(posts, data.posts, renderPost, 'No updates yet. Please check back soon.');
  };

  /* ======================= 7. OTHER PAGES ===================== */

  // ---- 7a. About (texts are filled automatically by data-setting; only the list needs code)
  Site.pages.about = async function () {
    var list = byId('achievements'), raw = Site.settings.achievements;
    var items = (Array.isArray(raw) ? raw : String(raw || '').split('\n'))
      .map(function (s) { return String(s).trim(); }).filter(Boolean);
    if (!items.length) { byId('achievements-section').hidden = true; return; }
    items.forEach(function (text) { var li = document.createElement('li'); li.textContent = text; list.appendChild(li); });
  };

  // ---- 7b. Services (also scrolls to the card chosen in the Services dropdown, e.g. services.html#service-air-ticketing)
  Site.pages.services = async function () {
    var box = byId('services-list');
    showSkeletons(box, 3);
    try {
      var list = await Site.api('getServices');
      fillList(box, list.length ? list : DEFAULT_SERVICES, renderService, 'Our services will be listed here soon.');
      var target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
      if (target) { target.classList.add('is-target'); if (target.scrollIntoView) target.scrollIntoView({ block: 'center' }); }
    } catch (err) { console.error(err); showState(box, 'error', 'We could not load the services. Please refresh the page. (' + err.message + ')'); }
  };

  // ---- 7c. Posts: newest first, "Load older posts" button, category filter
  Site.pages.posts = async function () {
    var feed = byId('feed'), more = byId('load-more'), filter = byId('category'), status = byId('feed-status');
    var toolbar = document.querySelector('.feed-toolbar');
    var page = 0, category = '', busy = false, filterBuilt = false;

    async function load(reset) {
      if (busy) return;                                       // blocks double clicks
      busy = true; more.disabled = true; status.textContent = '';
      if (reset) { page = 0; showSkeletons(feed, 2); }
      try {
        var res = await Site.api('getPosts', { page: page + 1, limit: cfg.POSTS_PER_PAGE, category: category });
        page = res.page;
        if (reset) feed.innerHTML = '';
        if (!filterBuilt && res.categories) {                 // build the filter once
          res.categories.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = c; filter.appendChild(o); });
          toolbar.hidden = !res.categories.length; filterBuilt = true;
        }
        if (!res.items.length && page === 1) showState(feed, 'empty', 'No posts yet. Please check back soon.');
        else res.items.forEach(function (p) { feed.appendChild(renderPost(p)); });
        more.hidden = !res.hasMore;
      } catch (err) {
        console.error(err);
        if (page === 0) showState(feed, 'error', 'We could not load the posts. Please refresh the page. (' + err.message + ')');
        else { status.textContent = 'Could not load more posts. ' + err.message; more.hidden = false; }
      } finally { busy = false; more.disabled = false; }
    }

    filter.addEventListener('change', function () { category = filter.value; load(true); });
    more.addEventListener('click', function () { load(false); });
    await load(true);
  };

  // ---- 7d. Photo gallery + lightbox
  var lightbox = null, lbItems = [], lbIndex = 0, lbTrigger = null;

  function buildLightbox() {
    lightbox = document.createElement('div');
    lightbox.className = 'lightbox'; lightbox.hidden = true;
    lightbox.setAttribute('role', 'dialog'); lightbox.setAttribute('aria-modal', 'true'); lightbox.setAttribute('aria-label', 'Photo and video viewer');
    lightbox.innerHTML =
      '<button class="lightbox__btn lightbox__close" type="button" aria-label="Close">&times;</button>' +
      '<button class="lightbox__btn lightbox__prev" type="button" aria-label="Previous">&#8249;</button>' +
      '<figure class="lightbox__figure"><div class="lightbox__stage"></div><figcaption class="lightbox__caption"></figcaption></figure>' +
      '<button class="lightbox__btn lightbox__next" type="button" aria-label="Next">&#8250;</button>';
    document.body.appendChild(lightbox);

    lightbox.querySelector('.lightbox__close').addEventListener('click', closeLightbox);
    lightbox.querySelector('.lightbox__prev').addEventListener('click', function () { stepLightbox(-1); });
    lightbox.querySelector('.lightbox__next').addEventListener('click', function () { stepLightbox(1); });
    lightbox.addEventListener('click', function (e) { if (e.target === lightbox) closeLightbox(); });   // click the dark area
    document.addEventListener('keydown', onLightboxKey);
  }

  function showLightboxItem() {
    var item = lbItems[lbIndex], m = item.media;
    var stage = lightbox.querySelector('.lightbox__stage');
    stage.innerHTML = '';
    var src = safeUrl(m.url || m.thumb_url);
    if (m.type === 'video') stage.appendChild(buildPlayer(m, item.title, Math.min(stage.clientWidth || 800, 900)));   // video plays inside the viewer
    else if (src) { var img = document.createElement('img'); img.src = src; img.alt = m.alt || item.title || ''; stage.appendChild(img); }
    else { var ph = document.createElement('div'); ph.className = 'thumb thumb--empty'; stage.appendChild(ph); }
    var cap = lightbox.querySelector('.lightbox__caption');
    cap.textContent = [item.title, item.description].filter(Boolean).join(': ');
    var single = lbItems.length < 2;
    lightbox.querySelector('.lightbox__prev').hidden = single;
    lightbox.querySelector('.lightbox__next').hidden = single;
  }

  function stepLightbox(dir) { lbIndex = (lbIndex + dir + lbItems.length) % lbItems.length; showLightboxItem(); }

  function openLightbox(items, index, trigger) {
    if (!lightbox) buildLightbox();
    lbItems = items; lbIndex = index; lbTrigger = trigger;
    showLightboxItem();
    lightbox.hidden = false;
    document.body.style.overflow = 'hidden';                  // stop the page scrolling behind
    lightbox.querySelector('.lightbox__close').focus();
  }

  function closeLightbox() {
    lightbox.hidden = true;
    lightbox.querySelector('.lightbox__stage').innerHTML = '';   // stops a playing video
    document.body.style.overflow = '';
    if (lbTrigger) lbTrigger.focus();                         // give focus back to the photo that was opened
  }

  function onLightboxKey(e) {
    if (!lightbox || lightbox.hidden) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft' && lbItems.length > 1) stepLightbox(-1);
    else if (e.key === 'ArrowRight' && lbItems.length > 1) stepLightbox(1);
    else if (e.key === 'Tab') {                               // keep keyboard focus inside the viewer
      var btns = $all('button:not([hidden])', lightbox), first = btns[0], last = btns[btns.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }

  Site.pages.gallery = async function () {
    var box = byId('gallery-grid'), chips = byId('chips'), active = '';
    showSkeletons(box, 3);
    var items;
    try { items = await Site.api('getGallery', { kind: 'photo' }); }
    catch (err) { console.error(err); showState(box, 'error', 'We could not load the photos. Please refresh the page. (' + err.message + ')'); return; }

    function draw() {                                         // shows the photos of the active category
      var shown = active ? items.filter(function (i) { return i.category === active; }) : items;
      fillList(box, shown, function (item) {
        return renderMediaCard(item, function (btn) { openLightbox(shown, shown.indexOf(item), btn); });
      }, 'Photos will appear here soon.');
    }

    var cats = items.map(function (i) { return i.category; }).filter(function (c, i, a) { return c && a.indexOf(c) === i; });
    if (cats.length > 1) {                                    // category chips (only when useful)
      chips.hidden = false;
      ['All'].concat(cats).forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'chip'; b.textContent = c;
        b.setAttribute('aria-pressed', String(c === 'All'));
        b.addEventListener('click', function () {
          active = c === 'All' ? '' : c;
          $all('.chip', chips).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          draw();
        });
        chips.appendChild(b);
      });
    }
    draw();
  };

  // ---- 7e. Video gallery (a video loads only after the visitor presses play)
  // width (optional): the pixel width of the box the player replaces. Facebook needs it to size its player correctly.
  function buildPlayer(m, title, width) {
    var info = videoInfo(m.url), outer = document.createElement('div'), wrap = document.createElement('div');
    outer.className = 'player-wrap'; wrap.className = 'player';
    outer.appendChild(wrap);
    if (info.embed) {
      var w = Math.max(280, Math.round(width || 640)), src = info.embed;
      if (info.facebook) src += '&width=' + w + '&height=' + Math.round(w / 1.6);
      var f = document.createElement('iframe');
      f.src = src; f.title = title || 'Video';
      f.allow = 'autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share; fullscreen';
      f.setAttribute('allowfullscreen', '');
      f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      if (!info.trusted) f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups');
      wrap.appendChild(f);
    } else if (info.file) {
      var v = document.createElement('video');
      v.src = info.file; v.controls = true; v.autoplay = true; v.playsInline = true;
      var poster = safeUrl(m.thumb_url); if (poster) v.poster = poster;
      wrap.appendChild(v);
    } else {
      wrap.className = 'player thumb thumb--empty';
      var msg = document.createElement('p');
      msg.className = 'player__msg'; msg.textContent = 'This video cannot be played. Its link is missing or not supported.';
      wrap.appendChild(msg);
    }
    if (info.open) {                                       // always give visitors a way out if an embedded player stays black
      var a = document.createElement('a');
      a.className = 'player__open'; a.href = info.open; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = 'Video not playing? Open it in a new tab';
      outer.appendChild(a);
    }
    return outer;
  }

  Site.pages.videos = async function () {
    var box = byId('video-grid');
    showSkeletons(box, 3);
    try {
      fillList(box, await Site.api('getGallery', { kind: 'video' }), function (item) {
        return renderMediaCard(item, function (btn) { btn.replaceWith(buildPlayer(item.media, item.title, btn.offsetWidth)); });
      }, 'Videos will appear here soon.');
    } catch (err) { console.error(err); showState(box, 'error', 'We could not load the videos. Please refresh the page. (' + err.message + ')'); }
  };

  // ---- 7f. Contact form (client checks are for convenience; the server checks again)
  Site.pages.contact = function () {
    var form = byId('contact-form'), status = byId('form-status'), btn = byId('send-btn');
    var openedAt = Date.now(), sending = false;
    var fields = ['name', 'email', 'phone', 'subject', 'message'];
    if (new URLSearchParams(location.search).get('topic') === 'quote') form.elements.subject.value = 'Quote request';   // from the "Get a Quote" button

    function val(n) { return form.elements[n].value.trim(); }

    function validate(d) {
      var e = {};
      if (d.name.length < 2 || d.name.length > 100) e.name = 'Please enter your name (2 to 100 characters).';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email) || d.email.length > 150) e.email = 'Please enter a valid email address.';
      if (d.phone && !/^[0-9+()\-\s]{6,30}$/.test(d.phone)) e.phone = 'Use only numbers, spaces, + ( ) and - (6 to 30 characters).';
      if (d.subject.length > 150) e.subject = 'Please keep the subject under 150 characters.';
      if (d.message.length < 10 || d.message.length > 2000) e.message = 'Please write a message of 10 to 2000 characters.';
      return e;
    }

    function showErrors(errors) {
      fields.forEach(function (n) {
        setText(byId('err-' + n), errors[n] || '');
        form.elements[n].setAttribute('aria-invalid', errors[n] ? 'true' : 'false');
      });
    }

    function setStatus(kind, text) {
      status.hidden = !text; status.textContent = text || '';
      status.className = 'alert alert--' + kind;
    }

    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (sending) return;                                    // blocks duplicate submissions
      var d = {}; fields.forEach(function (n) { d[n] = val(n); });
      var errors = validate(d); showErrors(errors); setStatus('ok', '');
      var firstBad = fields.filter(function (n) { return errors[n]; })[0];
      if (firstBad) { form.elements[firstBad].focus(); return; }

      if (val('website')) { setStatus('ok', 'Thank you. Your message has been sent.'); form.reset(); return; }   // bot caught: pretend success
      if (Date.now() - openedAt < 3000) { setStatus('error', 'Please check your message and press Send again.'); return; }  // too fast to be human

      sending = true; btn.disabled = true; btn.textContent = 'Sending…';
      try {
        d.requestId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random();
        await Site.post('submitContact', d);
        setStatus('ok', 'Thank you. Your message has been sent. We will reply soon.');
        form.reset();
      } catch (err) {
        console.error(err);
        setStatus('error', 'Your message was not sent. ' + err.message + ' Please try again.');
      } finally { sending = false; btn.disabled = false; btn.textContent = 'Send message'; }
    });

    fields.forEach(function (n) {                             // clear an error as soon as the person edits that field
      form.elements[n].addEventListener('input', function () { setText(byId('err-' + n), ''); form.elements[n].setAttribute('aria-invalid', 'false'); });
    });
  };

  /* ======================= 8. START-UP ================================ */
  async function boot() {
    renderShell();
    var page = document.body.dataset.page;
    if (page !== 'home') {                                   // home gets settings inside getHome
      try { applySettings(await Site.api('getSettings')); } catch (err) { console.error(err); }
    }
    if (Site.pages[page]) await Site.pages[page]();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
