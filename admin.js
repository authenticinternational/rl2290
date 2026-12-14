/* =========================================================================
   admin.js : the ONE script for every admin page.
   Each admin page is a tiny HTML file with <body data-admin="pageName">.
   TABLE OF CONTENTS (search for the number to jump to a section)
     1  Paths and session (the login token lives in sessionStorage)
     2  Talking to the backend: call()
     3  Small DOM helpers (h, toast, confirm box, dates, buttons)
     4  Page frame (navy sidebar with logo + top bar)
     5  Form fields and form dialogs
     6  Media picker, media fields and UPLOADS (photo resize, direct video upload to Drive)
     7  Pages: login, dashboard, posts, media, services, gallery, contacts, settings
     8  Start-up
   ========================================================================= */
(function () {
  'use strict';
  var cfg = window.APP_CONFIG;
  var Admin = { pages: {} };
  window.Admin = Admin;

  /* ======================= 1. PATHS AND SESSION ======================== */
  var BASE = document.currentScript.src.replace(/admin\.js.*$/, '');
  function url(path) { return BASE + path; }

  // sessionStorage: closing the tab ends the session, so the password is needed again next time
  var TOKEN_KEY = 'ai_admin_token';
  function getToken() { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function saveToken(t) { try { sessionStorage.setItem(TOKEN_KEY, t); } catch (e) { /* storage blocked */ } }
  function clearToken() { try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ } }
  function goLogin(reason) { clearToken(); location.href = url('admin-login.html') + (reason ? '?msg=' + reason : ''); }

  /* ======================= 2. BACKEND CALLS ============================ */
  function codeError(code, message) { var e = new Error(message); e.code = code; return e; }
  function newId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random(); }

  // The only function that talks to the server. A missing/expired token sends the admin back to the login page.
  async function call(action, data, timeoutMs) {
    if (cfg.USE_SAMPLE_DATA) throw codeError('SAMPLE', 'The admin area needs the real backend. In config.js set USE_SAMPLE_DATA to false and paste your API_URL.');
    if (!cfg.API_URL) throw codeError('CONFIG', 'API_URL is not set in config.js.');
    var ctrl = new AbortController(), timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 30000), json;
    try {
      var res = await fetch(cfg.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, token: getToken(), data: data || {} }), signal: ctrl.signal });
      json = await res.json();
    } catch (err) {
      throw codeError('NETWORK', err.name === 'AbortError' ? 'The server took too long to answer.' : 'Network problem. Check your connection and try again.');
    } finally { clearTimeout(timer); }
    if (!json.ok) {
      if (json.error.code === 'AUTH' && action !== 'login') goLogin('expired');
      throw codeError(json.error.code, json.error.message);
    }
    return json.data;
  }

  /* ======================= 3. SMALL DOM HELPERS ======================== */
  // h('div', {class:'x', text:'hi', onclick:fn}, child, [children]) builds elements safely (text is never parsed as HTML)
  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) add(c); else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
      });
    })(Array.prototype.slice.call(arguments, 2));
    return el;
  }

  function safeUrl(v) { v = v ? String(v).trim() : ''; return /^https?:/i.test(v) ? v : ''; }

  // Small drawn icons for the admin screens. The markup below is fixed (never visitor text), so innerHTML is safe here.
  var AICONS = {
    grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/><path d="m22 6-10 7L2 6"/>',
    sliders: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
    check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m22 4-10 10.01-3-3"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14 21 3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>'
  };
  function ico(name) {
    var s = h('span', { class: 'ico', 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + AICONS[name] + '</svg>';
    return s;
  }

  function fmt(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }
  function toLocalInput(iso) {                              // ISO -> value for <input type="datetime-local">
    var d = new Date(iso);
    if (!iso || isNaN(d)) return '';
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function toast(message, kind) {
    var box = document.getElementById('toasts');
    if (!box) { box = h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' }); document.body.appendChild(box); }
    var t = h('p', { class: 'toast toast--' + (kind || 'ok'), text: message });
    box.appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'error' ? 7000 : 3500);
  }

  // Runs fn while the button is disabled, so a double click can never send the request twice
  function run(btn, fn) {
    if (btn.disabled) return Promise.resolve();
    btn.disabled = true;
    return Promise.resolve().then(fn).catch(function (e) { toast(e.message, 'error'); }).then(function () { btn.disabled = false; });
  }

  function openDialog(dlg) {
    document.body.appendChild(dlg);
    dlg.addEventListener('close', function () { dlg.remove(); });
    dlg.showModal();
  }

  // Replacement for window.confirm: resolves true only when the admin presses the red button
  function confirmBox(message, okLabel) {
    return new Promise(function (resolve) {
      var answer = false, dlg = h('dialog', { class: 'dlg', 'aria-label': 'Please confirm' });
      dlg.appendChild(h('div', { class: 'dlg__body' }, h('p', { text: message })));
      dlg.appendChild(h('div', { class: 'dlg__actions' },
        h('button', { class: 'btn btn--quiet', type: 'button', text: 'Cancel', onclick: function () { dlg.close(); } }),
        h('button', { class: 'btn btn--danger', type: 'button', text: okLabel || 'Delete', onclick: function () { answer = true; dlg.close(); } })));
      dlg.addEventListener('close', function () { resolve(answer); });
      openDialog(dlg);
    });
  }

  function tag(text, kind) { return h('span', { class: 'tag tag--' + (kind || text), text: text }); }
  function muted(text) { return h('p', { class: 'muted', text: text }); }
  function errorBox(msg) { return h('p', { class: 'alert alert--error', role: 'alert', text: msg }); }

  // Previous / Next controls. res = { page, hasMore, total }
  function pager(box, res, go) {
    box.innerHTML = '';
    box.className = 'pager';
    box.appendChild(h('span', { class: 'muted', text: res.total + ' item' + (res.total === 1 ? '' : 's') }));
    if (res.page <= 1 && !res.hasMore) return;
    box.appendChild(h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Previous', disabled: res.page <= 1, onclick: function () { go(res.page - 1); } }));
    box.appendChild(h('span', { text: 'Page ' + res.page }));
    box.appendChild(h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Next', disabled: !res.hasMore, onclick: function () { go(res.page + 1); } }));
  }

  // Photo/video preview box (same look as the public site)
  function thumbBox(m) {
    var box = h('div', { class: 'thumb' }), src = safeUrl(m.thumb_url || (m.type === 'image' ? m.url : ''));
    var yt = !src && m.type === 'video' && /(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/)([\w-]{11})/.exec(m.url || '');
    if (yt) src = 'https://img.youtube.com/vi/' + yt[1] + '/hqdefault.jpg';
    if (src) box.appendChild(h('img', { src: src, alt: m.alt || '', loading: 'lazy' })); else box.classList.add('thumb--empty');
    if (m.type === 'video') box.appendChild(h('span', { class: 'thumb__play', 'aria-label': 'Video' }));
    return box;
  }

  /* ======================= 4. PAGE FRAME =============================== */
  var NAV = [['dashboard', 'Dashboard', 'grid'], ['posts', 'Posts', 'file'], ['media', 'Media', 'image'], ['services', 'Services', 'briefcase'],
             ['gallery', 'Gallery', 'camera'], ['contacts', 'Messages', 'mail'], ['settings', 'Settings', 'sliders']];

  // Same brand look as the website: logo + "Authentic" (white) / "International" (orange)
  function brandBlock(className, withAdminLabel) {
    return h('a', { class: className, href: url('admin-dashboard.html'), 'aria-label': 'Authentic International admin' },
      h('img', { src: url('logo.png'), alt: '', width: 46, height: 46 }),
      h('span', { class: 'adm__brandtext' }, h('span', { class: 'brand-a', text: 'Authentic' }), h('span', { class: 'brand-b', text: 'International' }),
        withAdminLabel ? h('small', { text: 'Admin' }) : null));
  }

  function buildFrame(page) {
    var app = document.getElementById('app'), content = h('main', { class: 'adm__main', id: 'content' });
    var nav = h('nav', { class: 'adm__nav', id: 'adm-nav', 'aria-label': 'Admin' });
    NAV.forEach(function (n) {
      nav.appendChild(h('a', { href: url('admin-' + n[0] + '.html'), class: n[0] === page ? 'is-active' : '', 'aria-current': n[0] === page ? 'page' : null }, ico(n[2]), h('span', { text: n[1] })));
    });
    var menuBtn = h('button', { class: 'adm__menu', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'adm-nav', text: 'Menu',
      onclick: function () { menuBtn.setAttribute('aria-expanded', String(nav.classList.toggle('is-open'))); } });
    var logout = h('button', { class: 'btn btn--sm btn--quiet', type: 'button',
      onclick: function () { run(logout, function () { return call('logout').catch(function () {}).then(function () { goLogin(''); }); }); } }, ico('logout'), 'Log out');
    app.innerHTML = '';
    app.appendChild(h('div', { class: 'adm' },
      h('aside', { class: 'adm__side' }, brandBlock('adm__brand', true), nav),
      h('div', { class: 'adm__body' },
        h('header', { class: 'adm__top' }, menuBtn, h('p', { class: 'adm__title', text: 'Website admin' }),
          h('a', { class: 'btn btn--sm btn--outline', href: url('index.html'), target: '_blank', rel: 'noopener' }, 'View website', ico('external')), logout),
        content)));
    return content;
  }

  function pageHead(title, buttons, subtitle) {
    return h('div', { class: 'page-head' }, h('div', {}, h('h1', { text: title }), subtitle ? muted(subtitle) : null), h('div', { class: 'page-head__actions' }, buttons || []));
  }

  /* ======================= 5. FORM FIELDS AND DIALOGS ================== */
  var fieldSeq = 0;

  // Builds one field. f = { name, label, type, required, max, options, help, rows, render }
  // types: text, url, email, textarea, select, checkbox, datetime, custom. Returns { node, get, error }
  function fieldNode(f, value) {
    var id = 'f' + (++fieldSeq), wrap = h('div', { class: 'field' }), err = h('p', { class: 'field__error', id: id + '-err' }), ctl, get;
    if (f.type === 'checkbox') {
      ctl = h('input', { type: 'checkbox', id: id }); ctl.checked = !!value;
      wrap.appendChild(h('label', { class: 'check', for: id }, ctl, ' ' + f.label));
      get = function () { return ctl.checked; };
    } else if (f.type === 'custom') {
      var c = f.render(value);
      wrap.appendChild(h('span', { class: 'field__label', text: f.label })); wrap.appendChild(c.node); get = c.get;
    } else {
      wrap.appendChild(h('label', { for: id, text: f.label + (f.required ? ' *' : '') }));
      if (f.type === 'textarea') ctl = h('textarea', { class: 'input', id: id, rows: f.rows || 4, maxlength: f.max });
      else if (f.type === 'select') {
        ctl = h('select', { class: 'input', id: id });
        f.options.forEach(function (o) { ctl.appendChild(h('option', { value: o[0], text: o[1] })); });
      } else ctl = h('input', { class: 'input', id: id, type: f.type === 'datetime' ? 'datetime-local' : (f.type || 'text'), maxlength: f.max, autocomplete: 'off' });
      ctl.value = f.type === 'datetime' ? toLocalInput(value) : (value == null ? '' : value);
      wrap.appendChild(ctl);
      get = function () {
        if (f.type === 'datetime') return ctl.value ? new Date(ctl.value).toISOString() : '';
        return f.type === 'select' ? ctl.value : ctl.value.trim();
      };
    }
    if (f.help) wrap.appendChild(h('p', { class: 'field__help', text: f.help }));
    wrap.appendChild(err);
    return { node: wrap, get: get, error: function (m) { err.textContent = m || ''; if (ctl) ctl.setAttribute('aria-invalid', m ? 'true' : 'false'); if (m && ctl) ctl.focus(); } };
  }

  // Opens a form in a dialog. o = { title, fields, values, saveLabel, wide, buttons:[{label,onClick(values)}], onSave(values) }
  // Resolves true if saved. The Save button is disabled while saving (no double submits).
  function formDialog(o) {
    return new Promise(function (resolve) {
      var saved = false, saving = false, nodes = {};
      var dlg = h('dialog', { class: 'dlg' + (o.wide ? ' dlg--wide' : ''), 'aria-label': o.title });
      var form = h('form', { class: 'form', novalidate: true });
      var status = h('p', { class: 'alert alert--error', role: 'alert', hidden: true });
      form.appendChild(h('h2', { text: o.title }));
      o.fields.forEach(function (f) { nodes[f.name] = fieldNode(f, (o.values || {})[f.name]); form.appendChild(nodes[f.name].node); });
      form.appendChild(status);
      function values() { var v = {}; o.fields.forEach(function (f) { v[f.name] = nodes[f.name].get(); }); return v; }

      var saveBtn = h('button', { class: 'btn btn--primary', type: 'submit', text: o.saveLabel || 'Save' });
      var actions = h('div', { class: 'dlg__actions' }, h('button', { class: 'btn btn--quiet', type: 'button', text: 'Cancel', onclick: function () { dlg.close(); } }));
      (o.buttons || []).forEach(function (b) { actions.appendChild(h('button', { class: 'btn btn--quiet', type: 'button', text: b.label, onclick: function () { b.onClick(values()); } })); });
      actions.appendChild(saveBtn);
      form.appendChild(actions);

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (saving) return;
        var v = values(), bad = null;
        o.fields.forEach(function (f) { nodes[f.name].error(''); });
        o.fields.forEach(function (f) {
          if (!bad && f.required && (v[f.name] === '' || v[f.name] == null)) { bad = f; nodes[f.name].error('This field is required.'); }
        });
        if (bad) return;
        saving = true; saveBtn.disabled = true; saveBtn.textContent = 'Saving…'; status.hidden = true;
        Promise.resolve(o.onSave(v)).then(function () { saved = true; dlg.close(); })
          .catch(function (e) { status.textContent = e.message; status.hidden = false; })
          .then(function () { saving = false; saveBtn.disabled = false; saveBtn.textContent = o.saveLabel || 'Save'; });
      });
      dlg.appendChild(form);
      dlg.addEventListener('close', function () { resolve(saved); });
      openDialog(dlg);
    });
  }

  /* ======================= 6. MEDIA PICKER AND FIELDS ================== */
  // Opens the media library. opt = { multiple, type ('image'|'video'|''), selected:[media] }. Resolves a list of media, or null if cancelled.
  function pickMedia(opt) {
    return new Promise(function (resolve) {
      var chosen = (opt.selected || []).slice(), state = { page: 1, q: '', type: opt.type || '', limit: 24 }, result = null;
      var dlg = h('dialog', { class: 'dlg dlg--wide', 'aria-label': 'Choose from media library' });
      var grid = h('div', { class: 'pick-grid' }), count = h('span', { class: 'muted' }), more = h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Load more', hidden: true });
      var q = h('input', { class: 'input', type: 'search', placeholder: 'Search media', 'aria-label': 'Search media' });
      var type = h('select', { class: 'input', 'aria-label': 'Type' }, h('option', { value: '', text: 'Photos and videos' }), h('option', { value: 'image', text: 'Photos' }), h('option', { value: 'video', text: 'Videos' }));
      type.value = state.type; if (opt.type) type.hidden = true;

      function has(id) { return chosen.some(function (m) { return m.media_id === id; }); }
      function refresh() { count.textContent = chosen.length + ' selected'; Array.prototype.forEach.call(grid.children, function (b) { if (b.dataset.id) b.setAttribute('aria-pressed', String(has(b.dataset.id))); }); }
      function card(m) {
        return h('button', { type: 'button', class: 'pick', 'data-id': m.media_id, 'aria-pressed': String(has(m.media_id)),
          onclick: function () {
            if (!opt.multiple) chosen = [m];
            else if (has(m.media_id)) chosen = chosen.filter(function (x) { return x.media_id !== m.media_id; });
            else chosen.push(m);
            refresh();
          } }, thumbBox(m), h('span', { class: 'pick__label', text: m.caption || m.file_name || m.type }));
      }
      async function load(reset) {
        if (reset) { state.page = 1; grid.innerHTML = ''; }
        try {
          var res = await call('media.list', state);
          res.items.forEach(function (m) { grid.appendChild(card(m)); });
          if (reset && !res.items.length) grid.appendChild(muted('No media found. Add photos or videos on the Media page first.'));
          more.hidden = !res.hasMore;
        } catch (e) { grid.appendChild(errorBox(e.message)); }
      }
      var timer;
      q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.q = q.value; load(true); }, 350); });
      type.addEventListener('change', function () { state.type = type.value; load(true); });
      more.addEventListener('click', function () { state.page++; load(false); });

      dlg.appendChild(h('div', { class: 'dlg__body' }, h('h2', { text: 'Media library' }), h('div', { class: 'toolbar' }, q, type,
        h('button', { class: 'btn btn--sm btn--outline', type: 'button', text: 'Upload new', onclick: function () { uploadDialog(null, function () { load(true); }); } })), grid, more));
      dlg.appendChild(h('div', { class: 'dlg__actions' }, count,
        h('button', { class: 'btn btn--quiet', type: 'button', text: 'Cancel', onclick: function () { dlg.close(); } }),
        h('button', { class: 'btn btn--primary', type: 'button', text: 'Use selected', onclick: function () { result = chosen; dlg.close(); } })));
      dlg.addEventListener('close', function () { resolve(result); });
      openDialog(dlg); refresh(); load(true);
    });
  }

  // One chosen photo/video (for service image, gallery item, logo, hero). f.mediaType limits the library.
  function mediaField(f, current) {
    var item = current || null, view = h('div', { class: 'media-field__view' });
    function draw() { view.innerHTML = ''; view.appendChild(item ? h('div', {}, thumbBox(item), muted(item.caption || item.file_name || '')) : muted('Nothing chosen')); }
    var node = h('div', { class: 'media-field' }, view,
      h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Choose from library', onclick: function () {
        pickMedia({ multiple: false, type: f.mediaType, selected: item ? [item] : [] }).then(function (r) { if (r && r.length) { item = r[0]; draw(); } }); } }),
      f.optional ? h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Remove', onclick: function () { item = null; draw(); } }) : null);
    draw();
    return { node: node, get: function () { return item ? item.media_id : ''; } };
  }

  // Ordered list of media for a post (add, reorder, remove)
  function mediaListField(initial) {
    var items = (initial || []).slice(), list = h('div', { class: 'media-list' });
    function draw() {
      list.innerHTML = '';
      if (!items.length) list.appendChild(muted('No photos or videos attached.'));
      items.forEach(function (m, i) {
        function move(d) { var j = i + d; if (j < 0 || j >= items.length) return; var t = items[i]; items[i] = items[j]; items[j] = t; draw(); }
        list.appendChild(h('div', { class: 'media-list__row' }, thumbBox(m), h('span', { class: 'media-list__name', text: m.caption || m.file_name || m.type }),
          h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Up', 'aria-label': 'Move up', disabled: i === 0, onclick: function () { move(-1); } }),
          h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Down', 'aria-label': 'Move down', disabled: i === items.length - 1, onclick: function () { move(1); } }),
          h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Remove', onclick: function () { items.splice(i, 1); draw(); } })));   // removes the link only, never the file
      });
    }
    var node = h('div', {}, list, h('button', { class: 'btn btn--sm btn--outline', type: 'button', text: 'Add from library', onclick: function () {
      pickMedia({ multiple: true, selected: items }).then(function (r) {
        if (!r) return;
        var keep = items.filter(function (m) { return r.some(function (x) { return x.media_id === m.media_id; }); });
        r.forEach(function (m) { if (!keep.some(function (x) { return x.media_id === m.media_id; })) keep.push(m); });
        items = keep; draw();
      }); } }));
    draw();
    return { node: node, items: function () { return items.slice(); }, get: function () { return items.map(function (m) { return m.media_id; }); } };
  }


  /* ---- 6b. UPLOADS ---------------------------------------------------------
     Photos: resized in the browser (max 2560 px, high quality) + a small preview, then sent to Apps Script, which saves them in Drive.
     Videos: Apps Script only gives out a private Drive upload address; the browser sends the file straight to Drive.
     The "Add link" option on the Media page always works as a fallback for videos.                                    */
  var IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'];
  var MAX_IMAGE_MB = 25, MAX_VIDEO_MB = cfg.MAX_VIDEO_MB || 500, MAX_RELAY_MB = cfg.MAX_RELAY_MB || 100;   // keep these the same in Code.gs

  function fileToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result)); };
      r.onerror = function () { reject(new Error('The file could not be read.')); };
      r.readAsDataURL(blob);
    });
  }
  function fileToBase64(blob) { return fileToDataUrl(blob).then(function (u) { return u.split(',')[1]; }); }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), objectUrl = null;
      img.onload = function () { if (objectUrl) URL.revokeObjectURL(objectUrl); resolve(img); };
      img.onerror = function () { reject(new Error('This picture could not be opened. The file may be damaged.')); };
      if (window.URL && URL.createObjectURL) { objectUrl = URL.createObjectURL(file); img.src = objectUrl; }
      else fileToDataUrl(file).then(function (u) { img.src = u; }, reject);
    });
  }

  // Draws the picture smaller (long side = maxSide) and returns { blob, width, height }
  function drawScaled(img, maxSide, type, quality) {
    var w = img.naturalWidth, h2 = img.naturalHeight, k = Math.min(1, maxSide / Math.max(w, h2));
    var cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h2 * k));
    var canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch;
    var g = canvas.getContext('2d');
    if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch); }      // JPEG has no transparency
    g.drawImage(img, 0, 0, cw, ch);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (b) { b ? resolve({ blob: b, width: cw, height: ch }) : reject(new Error('The picture could not be resized.')); }, type, quality);
    });
  }

  async function prepareImage(file) {
    var img = await loadImage(file), type = file.type === 'image/png' ? 'image/png' : 'image/jpeg', side = 2560, main;
    for (var i = 0; i < 4; i++) {                             // shrink more if the file is still too big for the server (5 MB)
      main = await drawScaled(img, side, type, 0.92);
      if (main.blob.size <= 4.5 * 1048576) break;
      side = Math.round(side * 0.75);
    }
    if (main.blob.size > 4.5 * 1048576) throw new Error('This picture is too large even after resizing.');
    var thumb = await drawScaled(img, 640, type, 0.85);
    return { mime: type, data: await fileToBase64(main.blob), thumb: await fileToBase64(thumb.blob), width: main.width, height: main.height };
  }

  // Takes one picture from the video (best effort: resolves null if the browser cannot decode it)
  function capturePoster(file) {
    return new Promise(function (resolve) {
      if (!(window.URL && URL.createObjectURL)) return resolve(null);
      var v = document.createElement('video'), src = URL.createObjectURL(file), finished = false;
      function done(val) { if (finished) return; finished = true; URL.revokeObjectURL(src); resolve(val); }
      v.muted = true; v.preload = 'metadata'; v.playsInline = true;
      v.onloadedmetadata = function () { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
      v.onseeked = function () {
        try {
          var k = Math.min(1, 640 / (v.videoWidth || 640)), c = document.createElement('canvas');
          c.width = Math.round((v.videoWidth || 640) * k); c.height = Math.round((v.videoHeight || 360) * k);
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          c.toBlob(function (b) { if (!b) return done(null); fileToBase64(b).then(done, function () { done(null); }); }, 'image/jpeg', 0.8);
        } catch (e) { done(null); }
      };
      v.onerror = function () { done(null); };
      setTimeout(function () { done(null); }, 8000);
      v.src = src;
    });
  }

  // Sends the video file straight to the Drive upload address. Resolves with the new Drive file id.
  // XMLHttpRequest is used (not fetch) because it reports upload progress.
  function putToDrive(uploadUrl, file, onProgress, handle) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      handle.abort = function () { x.abort(); };
      x.open('PUT', uploadUrl);
      x.setRequestHeader('Content-Type', file.type);
      x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = function () {
        if (x.status < 200 || x.status >= 300) return reject(new Error('Google Drive rejected the upload (code ' + x.status + ').'));
        try { resolve(JSON.parse(x.responseText).id); } catch (e) { reject(new Error('Google Drive answered in an unexpected way.')); }
      };
      x.onerror = function () { reject(new Error('The direct upload to Google Drive was blocked or interrupted. If this keeps happening, put the video on YouTube (unlisted) and use "Add link" instead.')); };
      x.onabort = function () { reject(codeError('CANCELLED', 'Cancelled.')); };
      x.send(file);
    });
  }

  // SLOWER ROUTE for videos: sends the file in parts through Apps Script (works even when the page is opened as file://).
  async function uploadVideoRelay(file, extra, ui) {
    var start = await call('media.startVideoRelay', Object.assign({ file_name: file.name, mime_type: file.type, size: file.size }, extra));
    var offset = 0, stopped = false, fileId = '';
    ui.handle.abort = function () { stopped = true; };
    while (offset < file.size) {
      if (stopped) throw codeError('CANCELLED', 'Cancelled.');
      var end = Math.min(offset + start.chunkBytes, file.size), data = await fileToBase64(file.slice(offset, end)), r = null;
      for (var tries = 0; !r; tries++) {                        // each part is retried up to 3 times (the server ignores repeats)
        try { r = await call('media.videoChunk', { upload_id: start.uploadId, offset: offset, data: data }, 120000); }
        catch (e) { if (tries >= 2 || e.code === 'UPLOAD_FAILED' || e.code === 'AUTH') throw e; }
      }
      offset = end; ui.progress(offset / file.size);
      if (r.done) fileId = r.file_id;
    }
    if (!fileId) throw new Error('The upload did not finish. Please try again.');
    return fileId;
  }

  // Uploads ONE file. replaceItem (optional) = the media item whose file is being replaced. ui = { status(text), progress(0..1), handle }
  async function uploadOne(file, replaceItem, ui) {
    var isImage = IMAGE_TYPES.indexOf(file.type) >= 0, isVideo = VIDEO_TYPES.indexOf(file.type) >= 0;
    if (!isImage && !isVideo) throw new Error('This file type is not allowed. Use JPEG, PNG or WebP photos, or MP4, WebM or MOV videos.');
    if (replaceItem && replaceItem.type !== (isImage ? 'image' : 'video')) throw new Error('A photo can only be replaced by a photo, and a video by a video.');
    var extra = replaceItem ? { media_id: replaceItem.media_id } : {}, requestId = newId();

    if (isImage) {
      if (file.size > MAX_IMAGE_MB * 1048576) throw new Error('This photo is larger than ' + MAX_IMAGE_MB + ' MB.');
      ui.status('Preparing photo…');
      var p = await prepareImage(file);
      ui.status('Uploading…');
      return call('media.uploadImage', Object.assign({ file_name: file.name, data: p.data, thumb: p.thumb, width: p.width, height: p.height, requestId: requestId }, extra), 120000);
    }
    if (file.size > MAX_VIDEO_MB * 1048576) throw new Error('This video is larger than ' + MAX_VIDEO_MB + ' MB. Put it on YouTube (unlisted) and use "Add link" instead.');
    ui.status('Preparing video…');
    var poster = await capturePoster(file);
    ui.status('Starting upload…');
    var fileId, tooBigForRelay = 'From this address videos up to ' + MAX_RELAY_MB + ' MB can be uploaded. For larger videos open the admin at http://localhost/aut_int/ (or your website address), or put the video on YouTube (unlisted) and use "Add link".';
    var useRelay = location.protocol === 'file:', direct = null;          // a page opened as file:// cannot upload straight to Drive
    if (!useRelay) {
      try { direct = await call('media.startVideoUpload', Object.assign({ file_name: file.name, mime_type: file.type, size: file.size, origin: location.origin }, extra)); }
      catch (e) { if (e.code === 'ORIGIN' && file.size <= MAX_RELAY_MB * 1048576) useRelay = true; else if (e.code === 'ORIGIN') throw new Error(tooBigForRelay); else throw e; }
    }
    if (useRelay) {
      if (file.size > MAX_RELAY_MB * 1048576) throw new Error(tooBigForRelay);
      ui.status('Uploading… 0%');
      fileId = await uploadVideoRelay(file, extra, ui);
    } else {
      ui.status('Uploading… 0%');
      fileId = await putToDrive(direct.uploadUrl, file, ui.progress, ui.handle);
    }
    ui.status('Finishing…');
    return call('media.finishVideoUpload', Object.assign({ file_id: fileId, thumb: poster || '', file_name: file.name, requestId: requestId }, extra), 120000);
  }

  // The upload window: pick files, watch progress, retry failures. onDone() runs after the window closes if anything was saved.
  function uploadDialog(replaceItem, onDone) {
    var dlg = h('dialog', { class: 'dlg dlg--wide', 'aria-label': replaceItem ? 'Replace file' : 'Upload files' }), list = h('div', { class: 'uploads' });
    var types = replaceItem ? (replaceItem.type === 'video' ? VIDEO_TYPES : IMAGE_TYPES) : IMAGE_TYPES.concat(VIDEO_TYPES);
    var input = h('input', { type: 'file', class: 'input', accept: types.join(','), multiple: !replaceItem, 'aria-label': 'Choose files' });
    var queue = [], running = false, anyDone = false, closed = false, current = null;

    async function pump() {                                    // one file at a time keeps Apps Script and the browser calm
      if (running) return;
      running = true;
      while (queue.length && !closed) await queue.shift()();
      running = false;
    }

    function addFile(file) {
      var bar = h('progress', { class: 'up__bar', max: 100, value: 0 }), status = h('span', { class: 'up__status', text: 'Waiting…' });
      var cancel = h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Cancel' });
      var retry = h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Try again', hidden: true });
      var row = h('div', { class: 'up' }, h('strong', { class: 'up__name', text: file.name }), bar, status, cancel, retry);
      var handle = {}, cancelled = false;
      var ui = { handle: handle, status: function (s) { status.textContent = s; },
                 progress: function (f) { bar.value = Math.round(f * 100); status.textContent = 'Uploading… ' + Math.round(f * 100) + '%'; } };
      list.appendChild(row);

      async function job() {
        if (cancelled) return;
        retry.hidden = true; cancel.hidden = false; bar.value = 0; current = handle;
        try { await uploadOne(file, replaceItem, ui); bar.value = 100; status.textContent = 'Done'; row.classList.add('up--done'); anyDone = true; }
        catch (e) {
          if (e.code === 'CANCELLED') status.textContent = 'Cancelled';
          else { status.textContent = e.message; row.classList.add('up--error'); retry.hidden = false; }
        }
        cancel.hidden = true; current = null;
      }
      cancel.addEventListener('click', function () {
        if (current === handle && !handle.abort) return;      // a photo that is already being saved cannot be stopped
        cancelled = true; status.textContent = 'Cancelled'; cancel.hidden = true;
        if (current === handle && handle.abort) handle.abort();
      });
      retry.addEventListener('click', function () { row.classList.remove('up--error'); cancelled = false; queue.push(job); pump(); });
      queue.push(job);
    }

    input.addEventListener('change', function () {
      Array.prototype.slice.call(input.files).forEach(addFile);
      input.value = '';                                        // lets the same file be chosen again
      pump();
    });
    dlg.appendChild(h('div', { class: 'dlg__body' },
      h('h2', { text: replaceItem ? 'Replace the file' : 'Upload photos and videos' }),
      muted('Photos (JPEG, PNG, WebP) are kept in high quality (up to 2560 px wide). Videos (MP4, WebM, MOV, up to ' + MAX_VIDEO_MB + ' MB) go straight to Google Drive and can take a while.'),
      replaceItem ? muted('Everything that uses this item will show the new file.') : null,
      location.protocol === 'file:' ? h('p', { class: 'alert alert--error', text: 'This page was opened as a file, so videos use the slower route (up to ' + MAX_RELAY_MB + ' MB). For faster and larger uploads open the admin at http://localhost/aut_int/admin-login.html (XAMPP).' }) : null,
      h('div', { class: 'field' }, input), list));
    dlg.appendChild(h('div', { class: 'dlg__actions' }, h('button', { class: 'btn btn--primary', type: 'button', text: 'Done', onclick: function () { dlg.close(); } })));
    dlg.addEventListener('close', function () { closed = true; if (current && current.abort) current.abort(); if (anyDone && onDone) onDone(); });
    openDialog(dlg);
  }

  /* ======================= 7. PAGES ==================================== */

  // ---- 7a. Login (the only page without the frame)
  Admin.pages.login = function (app) {
    var msg = (new URLSearchParams(location.search)).get('msg');
    var notes = { expired: 'Your session ended. Please log in again.', login: 'Please log in to continue.' };
    var pw = h('input', { class: 'input', id: 'pw', type: 'password', autocomplete: 'current-password', maxlength: 200, required: true });
    var status = h('p', { class: 'alert alert--error', role: 'alert', hidden: true });
    var btn = h('button', { class: 'btn btn--primary', type: 'submit', text: 'Log in' });
    var form = h('form', { class: 'form', novalidate: true }, msg && notes[msg] ? h('p', { class: 'alert alert--ok', text: notes[msg] }) : null,
      h('div', { class: 'field' }, h('label', { for: 'pw', text: 'Admin password' }), pw), status, btn);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (!pw.value) { status.textContent = 'Please type your password.'; status.hidden = false; return; }
      run(btn, function () {
        status.hidden = true;
        return call('login', { password: pw.value }).then(function (r) { pw.value = ''; saveToken(r.token); location.href = url('admin-dashboard.html'); })
          .catch(function (e) { status.textContent = e.message; status.hidden = false; pw.value = ''; pw.focus(); });
      });
    });
    app.appendChild(h('div', { class: 'login-wrap' }, h('div', { class: 'login' },
      h('img', { src: url('logo.png'), alt: 'Authentic International logo', width: 84, height: 84 }),
      h('h1', { class: 'login__name' }, h('span', { class: 'brand-a', text: 'Authentic ' }), h('span', { class: 'brand-b', text: 'International' })),
      h('p', { class: 'eyebrow', text: 'Admin login' }), form,
      h('p', { class: 'muted', text: 'You will need to log in again after you close this tab.' }),
      h('a', { class: 'text-link', href: url('index.html'), text: 'Back to website' }))));
    pw.focus();
  };

  // ---- 7b. Dashboard
  Admin.pages.dashboard = async function (root) {
    root.appendChild(pageHead('Dashboard', [
      h('a', { class: 'btn btn--sm btn--navy', href: url('admin-posts.html') }, ico('plus'), 'New post'),
      h('a', { class: 'btn btn--sm btn--outline', href: url('admin-media.html') }, ico('upload'), 'Upload media')], 'Welcome back. Here is a summary of your website.'));
    var d = await call('admin.getDashboard');
    var stats = h('div', { class: 'stats' });
    [['Published posts', d.publishedPosts, 'posts', 'check'], ['Draft posts', d.draftPosts, 'posts', 'pencil'], ['Scheduled posts', d.scheduledPosts, 'posts', 'clock'],
     ['Services', d.services, 'services', 'briefcase'], ['Gallery items', d.galleryItems, 'gallery', 'camera'], ['Unread messages', d.unreadMessages, 'contacts', 'mail']].forEach(function (s) {
      stats.appendChild(h('a', { class: 'stat' + (s[0] === 'Unread messages' && s[1] > 0 ? ' stat--alert' : ''), href: url('admin-' + s[2] + '.html') },
        h('span', { class: 'stat__icon' }, ico(s[3])), h('strong', { text: String(s[1]) }), h('span', { text: s[0] })));
    });
    root.appendChild(stats);

    var msgs = h('section', { class: 'panel' }, h('h2', { text: 'Recent messages' }));
    if (!d.recentContacts.length) msgs.appendChild(muted('No messages yet.'));
    d.recentContacts.forEach(function (c) {
      msgs.appendChild(h('p', { class: 'list-line' }, h('strong', { text: c.name }), ' ', tag(c.status), h('span', { class: 'muted', text: ' ' + fmt(c.submitted_at) }), h('br'), c.subject || c.preview));
    });
    var act = h('section', { class: 'panel' }, h('h2', { text: 'Recent activity' }));
    if (!d.recentActivity.length) act.appendChild(muted('No activity yet.'));
    d.recentActivity.forEach(function (a) { act.appendChild(h('p', { class: 'list-line' }, a.action.replace(/_/g, ' '), h('span', { class: 'muted', text: ' ' + fmt(a.timestamp) }))); });
    root.appendChild(h('div', { class: 'two-col' }, msgs, act));
  };

  // ---- 7c. Posts
  function previewPost(v, items) {                          // shows the post the way visitors will see it
    var dlg = h('dialog', { class: 'dlg dlg--wide', 'aria-label': 'Post preview' });
    var card = h('article', { class: 'post-card' },
      h('header', { class: 'post-card__head' }, h('span', { class: 'post-card__avatar', text: 'AI' }), h('div', { class: 'post-card__meta' },
        h('p', { class: 'post-card__author', text: 'Authentic International' }), h('span', { class: 'post-card__date', text: v.publish_at ? fmt(v.publish_at) : 'Not dated yet' })),
        v.category ? h('span', { class: 'badge', text: v.category }) : null),
      v.title ? h('h3', { class: 'post-card__title', text: v.title }) : null,
      h('p', { class: 'post-card__caption', text: v.caption }));
    if (items.length) card.appendChild(h('div', { class: 'media-grid media-grid--' + Math.min(items.length, 4) }, items.slice(0, 4).map(thumbBox)));
    dlg.appendChild(h('div', { class: 'dlg__body' }, h('h2', { text: 'Preview' }), muted('Status: ' + v.status + (v.is_featured ? ' (featured)' : '')), card));
    dlg.appendChild(h('div', { class: 'dlg__actions' }, h('button', { class: 'btn btn--primary', type: 'button', text: 'Close', onclick: function () { dlg.close(); } })));
    openDialog(dlg);
  }

  async function editPost(id) {                              // id empty = new post
    var post = id ? await call('posts.get', { post_id: id }) : { status: 'draft', media: [] };
    var ml = mediaListField(post.media), requestId = newId();
    return formDialog({
      title: id ? 'Edit post' : 'New post', wide: true, values: post, saveLabel: 'Save post',
      fields: [
        { name: 'title', label: 'Title (optional)', max: 150 },
        { name: 'caption', label: 'Text', type: 'textarea', rows: 6, max: 5000 },
        { name: 'category', label: 'Category (optional)', max: 60 },
        { name: 'status', label: 'Status', type: 'select', options: [['draft', 'Draft (hidden)'], ['published', 'Published'], ['scheduled', 'Scheduled']] },
        { name: 'publish_at', label: 'Publish date and time', type: 'datetime', help: 'Required for scheduled posts. For published posts it is the date shown on the post.' },
        { name: 'is_featured', label: 'Featured post', type: 'checkbox' },
        { name: 'media_ids', label: 'Photos and videos', type: 'custom', render: function () { return ml; } }
      ],
      buttons: [{ label: 'Preview', onClick: function (v) { previewPost(v, ml.items()); } }],
      onSave: function (v) { return call('posts.save', Object.assign({ post_id: id || '', requestId: requestId }, v)).then(function () { toast('Post saved'); }); }
    });
  }

  Admin.pages.posts = async function (root) {
    var state = { page: 1, q: '', status: '', category: '', limit: 10 };
    var q = h('input', { class: 'input', type: 'search', placeholder: 'Search posts', 'aria-label': 'Search posts' });
    var statusSel = h('select', { class: 'input', 'aria-label': 'Status' }, [['', 'All statuses'], ['published', 'Published'], ['draft', 'Draft'], ['scheduled', 'Scheduled']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var catSel = h('select', { class: 'input', 'aria-label': 'Category', hidden: true });
    var box = h('div'), pg = h('div');
    var addBtn = h('button', { class: 'btn btn--primary', type: 'button', text: 'New post', onclick: function () { editPost('').then(function (s) { if (s) load(); }).catch(function (e) { toast(e.message, 'error'); }); } });
    root.appendChild(pageHead('Posts', addBtn));
    root.appendChild(h('div', { class: 'toolbar' }, q, statusSel, catSel));
    root.appendChild(box); root.appendChild(pg);

    async function load() {
      box.innerHTML = ''; box.appendChild(muted('Loading…'));
      try {
        var res = await call('posts.list', state);
        if (catSel.options.length <= 1) {
          catSel.appendChild(h('option', { value: '', text: 'All categories' }));
          res.categories.forEach(function (c) { catSel.appendChild(h('option', { value: c, text: c })); });
          catSel.hidden = !res.categories.length;
        }
        box.innerHTML = '';
        if (!res.items.length) box.appendChild(h('p', { class: 'state state--empty', text: 'No posts found.' }));
        else box.appendChild(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, ['Post', 'Status', 'Date', 'Actions'].map(function (t) { return h('th', { scope: 'col', text: t }); }))),
          h('tbody', {}, res.items.map(row)))));
        pager(pg, res, function (p) { state.page = p; load(); });
      } catch (e) { box.innerHTML = ''; box.appendChild(errorBox(e.message)); }
    }

    function act(label, fn, kind) {                         // one row button: runs fn, then reloads the list
      var b = h('button', { class: 'btn btn--sm ' + (kind || 'btn--quiet'), type: 'button', text: label });
      b.addEventListener('click', function () { run(b, function () { return Promise.resolve(fn()).then(load); }); });
      return b;
    }
    function row(p) {
      var title = p.title || p.caption.slice(0, 70) || '(photos and videos only)';
      return h('tr', {}, h('td', {}, h('strong', { text: title }), p.is_featured ? [' ', tag('featured', 'featured')] : null, h('br'), muted((p.media_count || 0) + ' media' + (p.category ? ' · ' + p.category : ''))),
        h('td', {}, tag(p.status)), h('td', { text: fmt(p.publish_at) }),
        h('td', { class: 'actions' },
          act('Edit', function () { return editPost(p.post_id); }),
          act(p.status === 'published' ? 'Unpublish' : 'Publish', function () { return call('posts.setStatus', { post_id: p.post_id, status: p.status === 'published' ? 'draft' : 'published' }).then(function () { toast('Status changed'); }); }),
          act(p.is_featured ? 'Unfeature' : 'Feature', function () { return call('posts.setFeatured', { post_id: p.post_id, is_featured: !p.is_featured }); }),
          act('Delete', function () {
            return confirmBox('Delete this post? Its photos and videos stay in the media library.').then(function (yes) {
              if (yes) return call('posts.delete', { post_id: p.post_id }).then(function () { toast('Post deleted'); });
            });
          }, 'btn--danger')));
    }
    var timer;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.q = q.value; state.page = 1; load(); }, 350); });
    statusSel.addEventListener('change', function () { state.status = statusSel.value; state.page = 1; load(); });
    catSel.addEventListener('change', function () { state.category = catSel.value; state.page = 1; load(); });
    await load();
  };

  // ---- 7d. Media library (links now; uploading files from the computer comes in the next part)
  Admin.pages.media = async function (root) {
    var state = { page: 1, q: '', type: '', limit: 24 };
    var q = h('input', { class: 'input', type: 'search', placeholder: 'Search media', 'aria-label': 'Search media' });
    var typeSel = h('select', { class: 'input', 'aria-label': 'Type' }, [['', 'Photos and videos'], ['image', 'Photos'], ['video', 'Videos']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var box = h('div', { class: 'mcards' }), pg = h('div');
    var addBtn = h('button', { class: 'btn btn--primary', type: 'button', text: 'Add link', onclick: function () {
      var requestId = newId();
      formDialog({ title: 'Add a photo or video link', saveLabel: 'Add', values: { type: 'video' },
        fields: [{ name: 'type', label: 'Type', type: 'select', options: [['video', 'Video (YouTube, Vimeo, Google Drive, .mp4)'], ['image', 'Photo (direct image link)']] },
                 { name: 'url', label: 'Link', type: 'url', required: true, max: 500, help: 'Paste the full link starting with https://' },
                 { name: 'caption', label: 'Caption', max: 300 }, { name: 'alt_text', label: 'Alternative text (describes the picture for screen readers)', max: 200 }],
        onSave: function (v) { return call('media.addLink', Object.assign({ requestId: requestId }, v)).then(function () { toast('Added'); }); } })
        .then(function (s) { if (s) load(); });
    } });
    var uploadBtn = h('button', { class: 'btn btn--primary', type: 'button', text: 'Upload files', onclick: function () { uploadDialog(null, load); } });
    addBtn.className = 'btn btn--outline';
    root.appendChild(pageHead('Media library', [uploadBtn, addBtn]));
    root.appendChild(muted('Upload photos and videos from your computer, or add a link (YouTube, Vimeo, Google Drive).'));
    root.appendChild(h('div', { class: 'toolbar' }, q, typeSel)); root.appendChild(box); root.appendChild(pg);

    function card(m) {
      var info = h('div', { class: 'mcard__info' }, h('strong', { text: m.caption || m.file_name || '(no caption)' }), h('br'), tag(m.type, m.type), ' ', muted(m.used_count ? 'Used ' + m.used_count + '×' : 'Not used'));
      function btn(label, fn, kind) { var b = h('button', { class: 'btn btn--sm ' + (kind || 'btn--quiet'), type: 'button', text: label }); b.addEventListener('click', function () { run(b, fn); }); return b; }
      return h('article', { class: 'mcard' }, thumbBox(m), info, h('div', { class: 'actions' },
        btn('Edit', function () {
          return formDialog({ title: 'Edit details', values: m, fields: [{ name: 'caption', label: 'Caption', max: 300 }, { name: 'alt_text', label: 'Alternative text', max: 200 }],
            onSave: function (v) { return call('media.update', { media_id: m.media_id, caption: v.caption, alt_text: v.alt_text }).then(function () { toast('Saved'); }); } }).then(function (s) { if (s) load(); });
        }),
        m.source === 'drive' ? btn('Replace file', function () { uploadDialog(m, load); }) : null,
        btn('Where used', function () {
          return call('media.usage', { media_id: m.media_id }).then(function (u) {
            var parts = [].concat(u.posts.map(function (x) { return 'Post: ' + x; }), u.gallery.map(function (x) { return 'Gallery: ' + x; }), u.services.map(function (x) { return 'Service: ' + x; }), u.settings);
            toast(parts.length ? parts.join(' | ') : 'Not used anywhere. Safe to delete.');
          });
        }),
        btn('Delete', function () {
          return confirmBox('Delete this item from the library?').then(function (yes) {
            if (yes) return call('media.delete', { media_id: m.media_id }).then(function () { toast('Deleted'); load(); });
          });
        }, 'btn--danger')));
    }
    async function load() {
      box.innerHTML = ''; box.appendChild(muted('Loading…'));
      try {
        var res = await call('media.list', state); box.innerHTML = '';
        if (!res.items.length) box.appendChild(h('p', { class: 'state state--empty', text: 'No media found.' }));
        res.items.forEach(function (m) { box.appendChild(card(m)); });
        pager(pg, res, function (p) { state.page = p; load(); });
      } catch (e) { box.innerHTML = ''; box.appendChild(errorBox(e.message)); }
    }
    var timer;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.q = q.value; state.page = 1; load(); }, 350); });
    typeSel.addEventListener('change', function () { state.type = typeSel.value; state.page = 1; load(); });
    await load();
  };

  // ---- 7e. Services and 7f. Gallery share one list screen: ordered rows with edit / hide / delete / up / down
  function orderedListPage(root, o) {
    var box = h('div', { class: 'rows' });
    root.appendChild(pageHead(o.title, h('button', { class: 'btn btn--primary', type: 'button', text: o.addLabel, onclick: function () { edit(null); } })));
    root.appendChild(box);

    async function edit(item) {
      var requestId = newId();
      var saved = await formDialog({ title: item ? 'Edit' : o.addLabel, values: item ? Object.assign({}, item, o.valueMap ? o.valueMap(item) : {}) : { status: 'published' }, fields: o.fields,
        onSave: function (v) { return call(o.prefix + '.save', Object.assign({ requestId: requestId }, item ? o.idOf(item) : {}, v)).then(function () { toast('Saved'); }); } });
      if (saved) load();
    }
    async function load() {
      box.innerHTML = ''; box.appendChild(muted('Loading…'));
      try {
        var items = await call(o.prefix + '.list'); box.innerHTML = '';
        if (!items.length) box.appendChild(h('p', { class: 'state state--empty', text: o.empty }));
        items.forEach(function (it, i) {
          function btn(label, fn, kind, off) { var b = h('button', { class: 'btn btn--sm ' + (kind || 'btn--quiet'), type: 'button', text: label, disabled: off }); b.addEventListener('click', function () { run(b, fn); }); return b; }
          function move(d) {
            var ids = items.map(function (x) { return o.idOf(x)[o.idKey]; }), j = i + d, t = ids[i]; ids[i] = ids[j]; ids[j] = t;
            return call(o.prefix + '.reorder', { ids: ids }).then(load);
          }
          box.appendChild(h('article', { class: 'row-card' }, o.lead(it), h('div', { class: 'row-card__main' }, o.title_(it), ' ', tag(it.status), h('br'), muted(o.sub(it))),
            h('div', { class: 'actions' },
              btn('Up', function () { return move(-1); }, '', i === 0), btn('Down', function () { return move(1); }, '', i === items.length - 1),
              btn('Edit', function () { return edit(it); }),
              btn(it.status === 'published' ? 'Hide' : 'Show', function () {
                return call(o.prefix + '.save', Object.assign({}, it, { status: it.status === 'published' ? 'hidden' : 'published', image_media_id: it.image_media_id, media_id: it.media_id })).then(load);
              }),
              btn('Delete', function () {
                return confirmBox(o.deleteText).then(function (yes) { if (yes) return call(o.prefix + '.delete', o.idOf(it)).then(function () { toast('Deleted'); load(); }); });
              }, 'btn--danger'))));
        });
      } catch (e) { box.innerHTML = ''; box.appendChild(errorBox(e.message)); }
    }
    return load();
  }

  Admin.pages.services = function (root) {
    return orderedListPage(root, {
      title: 'Services', addLabel: 'Add service', prefix: 'services', idKey: 'service_id', idOf: function (s) { return { service_id: s.service_id }; },
      empty: 'No services yet.', deleteText: 'Delete this service?',
      valueMap: function (s) { return { image_media_id: s.image }; },          // gives the image field the full media item, not just its id
      lead: function (s) { return h('div', { class: 'row-card__lead' }, s.image ? thumbBox(s.image) : h('span', { class: 'icon', text: s.icon || '★' })); },
      title_: function (s) { return h('strong', { text: s.title }); }, sub: function (s) { return s.description.slice(0, 110); },
      fields: [
        { name: 'title', label: 'Title', required: true, max: 100 },
        { name: 'description', label: 'Description', type: 'textarea', max: 600 },
        { name: 'icon', label: 'Icon (an emoji or short text)', max: 8 },
        { name: 'image_media_id', label: 'Image (optional)', type: 'custom', render: function (v) { return mediaField({ mediaType: 'image', optional: true }, v); } },
        { name: 'link_url', label: 'Link (optional)', type: 'url', max: 300 },
        { name: 'status', label: 'Status', type: 'select', options: [['published', 'Published'], ['hidden', 'Hidden']] }]
    });
  };

  Admin.pages.gallery = function (root) {
    return orderedListPage(root, {
      title: 'Gallery', addLabel: 'Add to gallery', prefix: 'gallery', idKey: 'gallery_id', idOf: function (g) { return { gallery_id: g.gallery_id }; },
      empty: 'The gallery is empty.', valueMap: function (g) { return { media_id: g.media }; },
      deleteText: 'Remove this item from the gallery? The file stays in the media library.',
      lead: function (g) { return h('div', { class: 'row-card__lead' }, g.media ? thumbBox(g.media) : null); },
      title_: function (g) { return h('strong', { text: g.title || '(no title)' }); }, sub: function (g) { return (g.media ? g.media.type : 'missing media') + (g.category ? ' · ' + g.category : ''); },
      fields: [
        { name: 'media_id', label: 'Photo or video', type: 'custom', render: function (v) { return mediaField({}, v); } },
        { name: 'title', label: 'Title', max: 100 },
        { name: 'description', label: 'Description', max: 300 },
        { name: 'category', label: 'Category (optional)', max: 60 },
        { name: 'status', label: 'Status', type: 'select', options: [['published', 'Published'], ['hidden', 'Hidden']] }]
    });
  };

  // ---- 7g. Messages
  Admin.pages.contacts = async function (root) {
    var state = { page: 1, q: '', status: '', limit: 10 };
    var q = h('input', { class: 'input', type: 'search', placeholder: 'Search messages', 'aria-label': 'Search messages' });
    var statusSel = h('select', { class: 'input', 'aria-label': 'Status' }, [['', 'All messages'], ['unread', 'Unread'], ['read', 'Read']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var box = h('div'), pg = h('div');
    root.appendChild(pageHead('Messages')); root.appendChild(h('div', { class: 'toolbar' }, q, statusSel)); root.appendChild(box); root.appendChild(pg);

    function view(c) {
      var dlg = h('dialog', { class: 'dlg dlg--wide', 'aria-label': 'Message' });
      function setRead(status) { return call('contacts.setRead', { contact_id: c.contact_id, status: status }); }
      var toggle = h('button', { class: 'btn btn--quiet', type: 'button', text: 'Mark as unread', onclick: function () { run(toggle, function () { return setRead('unread').then(function () { dlg.close(); }); }); } });
      var del = h('button', { class: 'btn btn--danger', type: 'button', text: 'Delete', onclick: function () {
        run(del, function () { return confirmBox('Delete this message permanently?').then(function (yes) { if (yes) return call('contacts.delete', { contact_id: c.contact_id }).then(function () { toast('Message deleted'); dlg.close(); }); }); }); } });
      dlg.appendChild(h('div', { class: 'dlg__body' }, h('h2', { text: c.subject || '(no subject)' }),
        h('p', {}, h('strong', { text: c.name }), ' · ', h('a', { href: 'mailto:' + c.email, text: c.email }), c.phone ? ' · ' + c.phone : ''), muted(fmt(c.submitted_at)),
        h('p', { class: 'prose', text: c.message })));
      dlg.appendChild(h('div', { class: 'dlg__actions' }, del, toggle, h('button', { class: 'btn btn--primary', type: 'button', text: 'Close', onclick: function () { dlg.close(); } })));
      dlg.addEventListener('close', load);
      openDialog(dlg);
      if (c.status === 'unread') setRead('read').catch(function () {});     // opening a message marks it as read
    }

    async function load() {
      box.innerHTML = ''; box.appendChild(muted('Loading…'));
      try {
        var res = await call('contacts.list', state); box.innerHTML = '';
        if (!res.items.length) box.appendChild(h('p', { class: 'state state--empty', text: 'No messages found.' }));
        else box.appendChild(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
          h('thead', {}, h('tr', {}, ['From', 'Subject', 'Received', ''].map(function (t) { return h('th', { scope: 'col', text: t }); }))),
          h('tbody', {}, res.items.map(function (c) {
            return h('tr', { class: c.status === 'unread' ? 'is-unread' : '' }, h('td', {}, h('strong', { text: c.name }), h('br'), muted(c.email)),
              h('td', {}, tag(c.status), ' ', c.subject || c.message.slice(0, 60)), h('td', { text: fmt(c.submitted_at) }),
              h('td', { class: 'actions' }, h('button', { class: 'btn btn--sm btn--quiet', type: 'button', text: 'Open', onclick: function () { view(c); } })));
          })))));
        pager(pg, res, function (p) { state.page = p; load(); });
      } catch (e) { box.innerHTML = ''; box.appendChild(errorBox(e.message)); }
    }
    var timer;
    q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { state.q = q.value; state.page = 1; load(); }, 350); });
    statusSel.addEventListener('change', function () { state.status = statusSel.value; state.page = 1; load(); });
    await load();
  };

  // ---- 7h. Website settings
  Admin.pages.settings = async function (root) {
    var s = await call('settings.get');
    var NAVL = [['home', 'Home'], ['about', 'About'], ['services', 'Services'], ['posts', 'Posts'], ['gallery', 'Photos'], ['videos', 'Videos'], ['contact', 'Contact']];
    var sections = [
      ['General', [{ name: 'business_name', label: 'Business name', max: 100 }, { name: 'tagline', label: 'Tagline', max: 150 },
        { name: 'logo_media_id', label: 'Logo', type: 'custom', render: function () { return mediaField({ mediaType: 'image', optional: true }, s.logo); } }]],
      ['Home page banner', [{ name: 'hero_title', label: 'Banner title', max: 150 }, { name: 'hero_text', label: 'Banner text', type: 'textarea', max: 400 },
        { name: 'hero_media_id', label: 'Banner image', type: 'custom', render: function () { return mediaField({ mediaType: 'image', optional: true }, s.hero); } }]],
      ['About', [{ name: 'about_short', label: 'Short introduction (home page)', type: 'textarea', max: 400 }, { name: 'about_text', label: 'Company story', type: 'textarea', rows: 6, max: 5000 },
        { name: 'mission', label: 'Mission', type: 'textarea', max: 1000 }, { name: 'vision', label: 'Vision', type: 'textarea', max: 1000 }, { name: 'values', label: 'Values (one per line)', type: 'textarea', max: 1000 },
        { name: 'achievements', label: 'Achievements (one per line)', type: 'textarea', max: 2000 }]],
      ['Contact details', [{ name: 'phone', label: 'Phone', max: 40 }, { name: 'email', label: 'Email', type: 'email', max: 150 }, { name: 'address', label: 'Office address', type: 'textarea', rows: 2, max: 300 }]],
      ['Social media', [{ name: 'facebook_url', label: 'Facebook link', type: 'url', max: 300 }, { name: 'instagram_url', label: 'Instagram link', type: 'url', max: 300 },
        { name: 'linkedin_url', label: 'LinkedIn link', type: 'url', max: 300 }, { name: 'youtube_url', label: 'YouTube link', type: 'url', max: 300 }]],
      ['Footer', [{ name: 'footer_text', label: 'Footer text', max: 300 }]],
      ['Menu names', NAVL.map(function (n) { return { name: 'nav_' + n[0], label: 'Menu name for "' + n[1] + '"', max: 20 }; })],
      ['Message notifications', [{ name: 'notify_on_contact', label: 'Email me when a new message arrives', type: 'checkbox' },
        { name: 'notify_email', label: 'Send notifications to (blank = the Google account that owns the script)', type: 'email', max: 150 }]]
    ];
    var nodes = {}, form = h('form', { class: 'form settings', novalidate: true });
    NAVL.forEach(function (n) { s['nav_' + n[0]] = (s.nav_labels || {})[n[0]] || n[1]; });
    s.notify_on_contact = String(s.notify_on_contact).toLowerCase() !== 'false';
    sections.forEach(function (sec) {
      var panel = h('section', { class: 'panel' }, h('h2', { text: sec[0] }));
      sec[1].forEach(function (f) { nodes[f.name] = fieldNode(f, s[f.name]); panel.appendChild(nodes[f.name].node); });
      form.appendChild(panel);
    });
    var status = h('p', { class: 'alert', hidden: true, role: 'status' });
    var save = h('button', { class: 'btn btn--primary', type: 'submit', text: 'Save settings' });
    form.appendChild(status); form.appendChild(save);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      run(save, function () {
        var values = {}, labels = {};
        Object.keys(nodes).forEach(function (k) {
          if (k.indexOf('nav_') === 0) labels[k.slice(4)] = nodes[k].get(); else values[k] = nodes[k].get();
        });
        values.nav_labels = labels;
        return call('settings.save', { values: values }).then(function () { status.className = 'alert alert--ok'; status.textContent = 'Settings saved. The website shows them within a few minutes.'; status.hidden = false; toast('Settings saved'); })
          .catch(function (e) { status.className = 'alert alert--error'; status.textContent = e.message; status.hidden = false; });
      });
    });
    root.appendChild(pageHead('Website settings')); root.appendChild(form);
  };

  /* ======================= 8. START-UP ================================= */
  async function boot() {
    var page = document.body.dataset.admin, app = document.getElementById('app');
    if (page === 'login') { Admin.pages.login(app); return; }
    if (!getToken()) { goLogin('login'); return; }
    var content = buildFrame(page);
    try { await Admin.pages[page](content); }
    catch (err) { console.error(err); content.appendChild(errorBox(err.message)); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
