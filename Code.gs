/* =============================================================================
   Code.gs : Authentic International backend (Google Apps Script)
   Paste this whole file into the Apps Script editor of your Google Sheet
   (Sheet menu: Extensions > Apps Script). Setup steps are in the Part 4 guide.

   TABLE OF CONTENTS (search for the number to jump to a section)
     1  CONFIG                  limits and timings, change numbers here
     2  DATABASE SCHEMA         every sheet and its columns
     3  SMALL HELPERS           ids, text cleaning, JSON responses
     4  SHEET ACCESS            read / add / update rows
     5  CACHE                   speeds up public reads, cleared after admin changes
     6  AUDIT LOG               records important actions (never passwords)
     7  AUTHENTICATION          password check, session token, lockout
     8  PUBLIC DATA             settings, services, posts, gallery (read-only)
     9  CONTACT FORM            validation, spam limits, email notice
    10  ADMIN ACTIONS           dashboard, posts, media (links + uploads), services, gallery, contacts, settings
    11  REQUEST ROUTER          doGet / doPost: the web entry points
    12  SETUP + SHEET MENU      one-time setup, password, media folder, sample data, setup check, backup
   ============================================================================= */


/* ============================== 1. CONFIG ================================ */
var CONFIG = {
  SESSION_MINUTES: 60,           // how long an admin stays logged in (max 360)
  MAX_LOGIN_FAILS: 5,            // wrong passwords before the lockout starts
  LOCKOUT_MINUTES: 15,           // how long login stays locked
  HASH_ROUNDS: 2000,             // password hashing repeats (higher = safer but slower login)
  MIN_PASSWORD_LENGTH: 12,       // shortest allowed admin password
  CONTACT_PER_HOUR_ALL: 20,      // contact messages accepted per hour, all visitors together
  CONTACT_PER_HOUR_EMAIL: 3,     // contact messages accepted per hour from one email address
  DEFAULT_PAGE_SIZE: 6,          // posts per page when the site does not say
  MAX_PAGE_SIZE: 20,             // upper limit for posts per page
  CACHE_SECONDS: 300,            // public data cache time
  MAX_BODY_CHARS: 100000,        // largest request body for normal actions
  MAX_UPLOAD_BODY_CHARS: 12000000, // largest body for photo uploads (base64 text, about 9 MB of data)
  MAX_IMAGE_BYTES: 5 * 1048576,  // largest photo after the browser has resized it
  MAX_THUMB_BYTES: 900 * 1024,   // largest thumbnail / video poster
  MAX_VIDEO_MB: 500,             // largest video (also set MAX_VIDEO_MB in config.js)
  MAX_RELAY_MB: 100,             // largest video sent in parts THROUGH Apps Script (the slower route; also set MAX_RELAY_MB in config.js)
  MEDIA_FOLDER_NAME: 'Authentic International Media',   // Google Drive folder that holds all uploads

  // Website addresses allowed to upload videos straight to Google Drive. Add your GitHub Pages address here.
  // Format: protocol + domain (+ port if it is not 80/443), no slash at the end.
  UPLOAD_ORIGINS: ['http://localhost', 'http://127.0.0.1:5500', 'https://YOUR-NAME.github.io']
};
var VIDEO_TYPES = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v' };


/* ========================== 2. DATABASE SCHEMA =========================== */
// 'name:type'  type is text (default), bool or num. The FIRST column of each sheet is its unique ID.
// IDs look like pst_1a2b3c4d5e6f. Row numbers are never used as IDs.
var SCHEMA = {
  Posts:      ['post_id', 'title', 'caption', 'category', 'status', 'is_featured:bool', 'publish_at', 'created_at', 'updated_at', 'created_by'],
  PostMedia:  ['post_id', 'media_id', 'sort_order:num'],
  Media:      ['media_id', 'type', 'source', 'drive_file_id', 'thumb_file_id', 'external_url', 'file_name', 'mime_type',
               'size_bytes:num', 'width:num', 'height:num', 'caption', 'alt_text', 'status', 'uploaded_at', 'uploaded_by'],
  Services:   ['service_id', 'title', 'description', 'icon', 'image_media_id', 'link_url', 'sort_order:num', 'status', 'updated_at'],
  Gallery:    ['gallery_id', 'media_id', 'title', 'description', 'category', 'sort_order:num', 'status', 'updated_at'],
  Settings:   ['key', 'value', 'group', 'updated_at'],
  Contacts:   ['contact_id', 'name', 'email', 'phone', 'subject', 'message', 'status', 'submitted_at'],
  Admins:     ['admin_id', 'display_name', 'role', 'is_active:bool', 'created_at', 'last_login_at'],
  AuditLogs:  ['log_id', 'timestamp', 'admin_id', 'action', 'entity_type', 'entity_id', 'details']
};

// Settings the PUBLIC website may read. Anything not listed here (for example notify_email) stays private.
var PUBLIC_SETTING_KEYS = ['business_name', 'tagline', 'hero_title', 'hero_text', 'about_short', 'about_text', 'mission', 'vision',
  'values', 'achievements', 'phone', 'email', 'address', 'footer_text', 'facebook_url', 'instagram_url', 'linkedin_url',
  'youtube_url', 'nav_labels'];

// Starting values written by the setup (key, value, group)
var DEFAULT_SETTINGS = [
  ['business_name', 'Authentic International', 'general'],
  ['tagline', 'Trusted business partner', 'general'],
  ['hero_title', 'Business you can trust, worldwide', 'hero'],
  ['hero_text', 'We deliver honest work, clear communication and dependable results for our clients.', 'hero'],
  ['hero_media_id', '', 'hero'],
  ['logo_media_id', '', 'general'],
  ['about_short', 'Authentic International is a business built on reliability.', 'about'],
  ['about_text', 'Write your company story here.', 'about'],
  ['mission', '', 'about'], ['vision', '', 'about'], ['values', '', 'about'],
  ['achievements', '', 'about'],
  ['phone', '', 'contact'], ['email', '', 'contact'], ['address', '', 'contact'],
  ['facebook_url', '', 'social'], ['instagram_url', '', 'social'], ['linkedin_url', '', 'social'], ['youtube_url', '', 'social'],
  ['footer_text', 'Trusted business partner.', 'footer'],
  ['nav_labels', '{"home":"Home","about":"About","services":"Services","posts":"Posts","gallery":"Photos","videos":"Videos","contact":"Contact"}', 'general'],
  ['notify_on_contact', 'true', 'private'],
  ['notify_email', '', 'private']
];


/* ============================ 3. SMALL HELPERS ============================ */
function uid_(prefix) { return prefix + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function nowIso_() { return new Date().toISOString(); }

// Turns 'Posts' into [{name:'post_id', type:'text'}, ...]
function cols_(sheetName) {
  return SCHEMA[sheetName].map(function (s) { var p = s.split(':'); return { name: p[0], type: p[1] || 'text' }; });
}

// Plain text only: removes HTML tags and control characters, trims, limits length.
function cleanText_(value, max, keepNewlines) {
  var s = value == null ? '' : String(value);
  s = s.replace(/<[^>]*>/g, '');
  s = s.replace(keepNewlines ? /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ');
  return s.replace(/\r\n?/g, '\n').trim().slice(0, max);
}

// Spreadsheet formula protection: text starting with = + - @ gets a leading apostrophe on save, removed on read.
function safeCell_(s) { return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; }
function unsafeCell_(s) { return /^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s; }

function toBool_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }

function safeId_(v) { v = String(v || ''); return /^[\w-]{10,120}$/.test(v) ? v : ''; }        // Google Drive file IDs
function safeHttp_(v) { v = String(v || '').trim(); return /^https?:\/\//i.test(v) ? v : ''; }  // only http(s) links go public

// Errors the visitor may see (everything else becomes a generic message)
function apiError_(code, message) { var e = new Error(message); e.code = code; return e; }

function ok_(data) { return json_({ ok: true, data: data }); }
function fail_(code, message) { return json_({ ok: false, error: { code: code, message: message } }); }
function json_(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

function failFrom_(err) {
  if (err && err.code) return fail_(err.code, err.message);
  console.error(err && err.stack ? err.stack : err);                    // details stay in the Apps Script log
  return fail_('SERVER', 'Something went wrong. Please try again.');
}


/* ============================ 4. SHEET ACCESS ============================= */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw apiError_('SETUP', 'The sheet "' + name + '" is missing. Run: Authentic Admin > 1. Set up database.');
  return sh;
}

function fromCell_(v, type) {
  if (type === 'bool') return toBool_(v);
  if (type === 'num') return Number(v) || 0;
  if (v instanceof Date) return v.toISOString();
  return unsafeCell_(v == null ? '' : String(v));
}

function toCell_(v, type) {
  if (type === 'bool') return toBool_(v) ? 'TRUE' : 'FALSE';
  if (type === 'num') return (v === '' || v == null) ? '' : String(Number(v) || 0);
  return safeCell_(v == null ? '' : String(v));
}

// Returns every row as an object, e.g. [{post_id:'pst_..', title:'..'}, ...]
function readAll_(name) {
  var cols = cols_(name), sh = sheet_(name), last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues()
    .map(function (row) { var o = {}; cols.forEach(function (c, i) { o[c.name] = fromCell_(row[i], c.type); }); return o; })
    .filter(function (o) { return o[cols[0].name] !== ''; });
}

function withLock_(fn) {                                               // one writer at a time
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function appendRow_(name, obj) {
  withLock_(function () {
    sheet_(name).appendRow(cols_(name).map(function (c) { return toCell_(obj[c.name], c.type); }));
  });
}

// Changes only the fields in 'patch' for the row whose ID matches. Returns true if found.
function updateRowById_(name, id, patch) {
  return withLock_(function () {
    var cols = cols_(name), sh = sheet_(name), last = sh.getLastRow();
    if (last < 2) return false;
    var ids = sh.getRange(2, 1, last - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) !== id) continue;
      cols.forEach(function (c, ci) {
        if (ci > 0 && patch.hasOwnProperty(c.name)) sh.getRange(i + 2, ci + 1).setValue(toCell_(patch[c.name], c.type));
      });
      return true;
    }
    return false;
  });
}


// Deletes every row whose column 'colName' equals 'value'. Returns how many rows were removed.
function deleteRowsWhere_(name, colName, value) {
  return withLock_(function () {
    var cols = cols_(name), idx = cols.map(function (c) { return c.name; }).indexOf(colName);
    var sh = sheet_(name), last = sh.getLastRow(), removed = 0;
    if (last < 2) return 0;
    var vals = sh.getRange(2, idx + 1, last - 1, 1).getValues();
    for (var i = vals.length - 1; i >= 0; i--) {            // bottom to top so row numbers stay valid
      if (String(vals[i][0]) === value) { sh.deleteRow(i + 2); removed++; }
    }
    return removed;
  });
}


/* ================================ 5. CACHE ================================ */
function sha256Hex_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2); }).join('');
}

function cacheVersion_() { return PropertiesService.getScriptProperties().getProperty('CACHE_VERSION') || '1'; }
function bumpCache_() { PropertiesService.getScriptProperties().setProperty('CACHE_VERSION', Date.now() + Utilities.getUuid().slice(0, 8)); }  // call after ANY admin change (random part: two changes in the same millisecond still get different versions)

// Returns saved public data if fresh, otherwise runs fn() and saves the result
function cached_(key, fn) {
  var cache = CacheService.getScriptCache(), k = 'pub_' + cacheVersion_() + '_' + sha256Hex_(key).slice(0, 32);
  var hit = cache.get(k);
  if (hit) return JSON.parse(hit);
  var data = fn();
  try { var s = JSON.stringify(data); if (s.length < 90000) cache.put(k, s, CONFIG.CACHE_SECONDS); } catch (e) { /* too big: skip cache */ }
  return data;
}

// Counts events inside a time window. Returns false when the limit is already reached.
function allowHit_(key, limit, seconds) {
  return withLock_(function () {
    var cache = CacheService.getScriptCache(), n = Number(cache.get(key) || 0);
    if (n >= limit) return false;
    cache.put(key, String(n + 1), seconds);
    return true;
  });
}


/* ============================== 6. AUDIT LOG ============================== */
// Never pass passwords or tokens in 'details'.
function audit_(adminId, action, entityType, entityId, details) {
  try {
    appendRow_('AuditLogs', { log_id: uid_('log'), timestamp: nowIso_(), admin_id: adminId || '', action: action,
      entity_type: entityType || '', entity_id: entityId || '', details: cleanText_(details, 300) });
  } catch (e) { console.error('Audit failed', e); }                    // a log problem must never block the real action
}


/* ============================ 7. AUTHENTICATION ===========================
   The password is stored ONLY as a salted hash in Script Properties (private).
   Login returns a random session token. Only a hash of the token is kept in the cache.
   Every admin request must send that token and it is checked on the server each time. */
function hashPassword_(password, salt) {
  var h = sha256Hex_(salt + ':' + password);
  for (var i = 1; i < CONFIG.HASH_ROUNDS; i++) h = sha256Hex_(h + salt + password);
  return h;
}

function sameText_(a, b) {                                              // compares without stopping at the first difference
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function firstActiveAdmin_() {
  var list = readAll_('Admins').filter(function (a) { return a.is_active; });
  return list.length ? list[0] : null;
}

// Saves a new password for an admin (used by the sheet menu)
function setAdminPassword_(adminId, password) {
  if (typeof password !== 'string' || password.length < CONFIG.MIN_PASSWORD_LENGTH)
    throw apiError_('WEAK_PASSWORD', 'The password must have at least ' + CONFIG.MIN_PASSWORD_LENGTH + ' characters.');
  var props = PropertiesService.getScriptProperties(), salt = Utilities.getUuid();
  props.setProperty('PW_SALT_' + adminId, salt);
  props.setProperty('PW_HASH_' + adminId, hashPassword_(password, salt));
  audit_(adminId, 'password_set', 'admin', adminId, '');
}

function isLocked_() { return Number(CacheService.getScriptCache().get('login_fails') || 0) >= CONFIG.MAX_LOGIN_FAILS; }
function registerLoginFail_() {
  withLock_(function () {
    var cache = CacheService.getScriptCache();
    cache.put('login_fails', String(Number(cache.get('login_fails') || 0) + 1), CONFIG.LOCKOUT_MINUTES * 60);
  });
}

// action 'login': { password } -> { token, expiresInMinutes, adminName }
function login_(data) {
  if (isLocked_()) throw apiError_('LOCKED', 'Too many wrong attempts. Please try again in ' + CONFIG.LOCKOUT_MINUTES + ' minutes.');
  var password = (data && typeof data.password === 'string') ? data.password : '';
  var admin = firstActiveAdmin_(), good = false;
  if (admin && password.length > 0 && password.length <= 200) {
    var props = PropertiesService.getScriptProperties();
    var salt = props.getProperty('PW_SALT_' + admin.admin_id), hash = props.getProperty('PW_HASH_' + admin.admin_id);
    if (salt && hash) good = sameText_(hashPassword_(password, salt), hash);
  }
  if (!good) {
    registerLoginFail_();
    audit_('', 'login_fail', 'admin', '', '');
    throw apiError_('BAD_LOGIN', 'The password is not correct.');
  }
  CacheService.getScriptCache().remove('login_fails');
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put('sess_' + sha256Hex_(token), JSON.stringify({ a: admin.admin_id }), CONFIG.SESSION_MINUTES * 60);
  updateRowById_('Admins', admin.admin_id, { last_login_at: nowIso_() });
  audit_(admin.admin_id, 'login_ok', 'admin', admin.admin_id, '');
  return { token: token, expiresInMinutes: CONFIG.SESSION_MINUTES, adminName: admin.display_name };
}

// Every admin action starts here. Returns the admin_id or throws AUTH.
function requireAdmin_(token) {
  if (typeof token !== 'string' || token.length < 32) throw apiError_('AUTH', 'Please log in.');
  var saved = CacheService.getScriptCache().get('sess_' + sha256Hex_(token));
  if (!saved) throw apiError_('AUTH', 'Your session has expired. Please log in again.');
  var adminId = JSON.parse(saved).a;
  var stillActive = readAll_('Admins').some(function (a) { return a.admin_id === adminId && a.is_active; });
  if (!stillActive) throw apiError_('AUTH', 'This account is not active.');
  return adminId;
}

function logout_(token, adminId) {
  CacheService.getScriptCache().remove('sess_' + sha256Hex_(token));
  audit_(adminId, 'logout', 'admin', adminId, '');
}


/* ============================= 8. PUBLIC DATA =============================
   Everything here is READ-ONLY and returns published content only.          */
// Widths (pixels) requested from Google Drive. Drive never enlarges: a photo smaller than this is served at its own size.
var PHOTO_CARD_WIDTH = 1280, PHOTO_FULL_WIDTH = 2560;

function driveThumb_(fileId, width) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(fileId) + '&sz=w' + width; }

function activeMediaMap_() {
  var map = {};
  readAll_('Media').forEach(function (m) { if (m.status === 'active') map[m.media_id] = m; });
  return map;
}

// Converts a Media row into what the website needs (never exposes uploader or file names)
function publicMedia_(m) {
  if (!m) return null;
  var fid = safeId_(m.drive_file_id), tid = safeId_(m.thumb_file_id), ext = safeHttp_(m.external_url);
  var out = { media_id: m.media_id, type: m.type, thumb_url: '', url: '', alt: cleanText_(m.alt_text, 200), caption: cleanText_(m.caption, 300) };
  if (m.type === 'video') {
    out.url = (m.source === 'drive' && fid) ? 'https://drive.google.com/file/d/' + fid + '/view' : ext;
    out.thumb_url = tid ? driveThumb_(tid, 960) : ((m.source === 'drive' && fid) ? driveThumb_(fid, 960) : '');
  } else if (m.source === 'drive' && fid) {
    out.thumb_url = driveThumb_(fid, PHOTO_CARD_WIDTH);     // cards and grids: sharp even on high-resolution screens
    out.url = driveThumb_(fid, PHOTO_FULL_WIDTH);           // lightbox and full-size views: as large as the stored photo
  } else {
    out.thumb_url = out.url = ext;
  }
  return out;
}

function isLive_(post) {                                               // published, or scheduled and its time has come
  return post.status === 'published' || (post.status === 'scheduled' && Date.parse(post.publish_at) <= Date.now());
}

function bySort_(a, b) { return a.sort_order - b.sort_order; }

function getSettings_() {
  return cached_('settings', function () {
    var rows = readAll_('Settings'), all = {}, out = {};
    rows.forEach(function (r) { all[r.key] = r.value; });
    PUBLIC_SETTING_KEYS.forEach(function (k) { if (all.hasOwnProperty(k)) out[k] = all[k]; });
    try { out.nav_labels = out.nav_labels ? JSON.parse(out.nav_labels) : {}; } catch (e) { out.nav_labels = {}; }
    var media = activeMediaMap_(), logo = publicMedia_(media[all.logo_media_id]), hero = publicMedia_(media[all.hero_media_id]);
    out.logo_url = logo ? logo.url : '';
    out.hero_image_url = hero ? hero.url : '';
    return out;
  });
}

function getServices_() {
  return cached_('services', function () {
    var media = activeMediaMap_();
    return readAll_('Services').filter(function (s) { return s.status === 'published'; }).sort(bySort_).map(function (s) {
      var img = publicMedia_(media[s.image_media_id]);
      return { service_id: s.service_id, title: s.title, description: s.description, icon: s.icon,
               image_url: img ? img.url : '', link_url: safeHttp_(s.link_url) };
    });
  });
}

// All live posts, newest first, each with its media attached
function livePosts_() {
  return cached_('live_posts', function () {
    var media = activeMediaMap_(), links = {};
    readAll_('PostMedia').sort(bySort_).forEach(function (l) { (links[l.post_id] = links[l.post_id] || []).push(l.media_id); });
    return readAll_('Posts').filter(isLive_)
      .sort(function (a, b) { return Date.parse(b.publish_at) - Date.parse(a.publish_at); })
      .map(function (p) {
        return { post_id: p.post_id, title: p.title, caption: p.caption, category: p.category, is_featured: p.is_featured, publish_at: p.publish_at,
                 media: (links[p.post_id] || []).map(function (id) { return publicMedia_(media[id]); }).filter(Boolean) };
      });
  });
}

function getPosts_(params) {
  var page = Math.max(1, parseInt(params.page, 10) || 1);
  var limit = Math.min(CONFIG.MAX_PAGE_SIZE, Math.max(1, parseInt(params.limit, 10) || CONFIG.DEFAULT_PAGE_SIZE));
  var category = cleanText_(params.category, 60);
  var all = livePosts_(), cats = [];
  all.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
  var list = category ? all.filter(function (p) { return p.category === category; }) : all;
  var start = (page - 1) * limit;
  return { items: list.slice(start, start + limit), page: page, hasMore: start + limit < list.length, categories: cats };
}

function getGallery_(kind) {
  return cached_('gallery_' + kind, function () {
    var media = activeMediaMap_();
    return readAll_('Gallery').filter(function (g) { return g.status === 'published'; }).sort(bySort_).map(function (g) {
      return { gallery_id: g.gallery_id, title: g.title, description: g.description, category: g.category, media: publicMedia_(media[g.media_id]) };
    }).filter(function (g) {
      return g.media && (!kind || g.media.type === (kind === 'photo' ? 'image' : 'video'));
    });
  });
}

function getHome_() {
  return { settings: getSettings_(), services: getServices_().slice(0, 6), posts: livePosts_().slice(0, 3), media: getGallery_('').slice(0, 6) };
}


/* ============================= 9. CONTACT FORM ============================ */
// action 'submitContact'. The browser already checked these fields; the server checks AGAIN because the browser cannot be trusted.
function submitContact_(d) {
  if (!d || typeof d !== 'object') throw apiError_('BAD_REQUEST', 'Invalid request.');
  if (cleanText_(d.website, 100)) return { received: true };            // spam trap field was filled: pretend success, save nothing

  var name = cleanText_(d.name, 100), email = cleanText_(d.email, 150).toLowerCase(), phone = cleanText_(d.phone, 30);
  var subject = cleanText_(d.subject, 150), message = cleanText_(d.message, 2000, true);
  if (name.length < 2) throw apiError_('INVALID', 'Please enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw apiError_('INVALID', 'Please enter a valid email address.');
  if (phone && !/^[0-9+()\-\s]{6,30}$/.test(phone)) throw apiError_('INVALID', 'The phone number is not valid.');
  if (message.length < 10) throw apiError_('INVALID', 'Please write a longer message (at least 10 characters).');

  var cache = CacheService.getScriptCache(), reqKey = 'req_' + sha256Hex_(cleanText_(d.requestId, 80) || email + message).slice(0, 32);
  if (cache.get(reqKey)) return { received: true };                     // same submission sent twice: ignore the copy

  if (!allowHit_('contact_all', CONFIG.CONTACT_PER_HOUR_ALL, 3600) ||
      !allowHit_('contact_' + sha256Hex_(email).slice(0, 24), CONFIG.CONTACT_PER_HOUR_EMAIL, 3600))
    throw apiError_('RATE_LIMIT', 'Too many messages were sent. Please try again later.');

  appendRow_('Contacts', { contact_id: uid_('con'), name: name, email: email, phone: phone, subject: subject, message: message,
    status: 'unread', submitted_at: nowIso_() });
  cache.put(reqKey, '1', 6 * 3600);
  notifyOwner_(name, email, subject, message);
  return { received: true };
}

// Email notice to the owner. A mail problem never stops the message from being saved.
function notifyOwner_(name, email, subject, message) {
  try {
    var s = {};
    readAll_('Settings').forEach(function (r) { s[r.key] = r.value; });
    if (String(s.notify_on_contact).toLowerCase() === 'false') return;
    var to = cleanText_(s.notify_email, 150) || Session.getEffectiveUser().getEmail();
    MailApp.sendEmail({ to: to, replyTo: email, subject: 'New website message: ' + (subject || 'no subject'),
      body: 'From: ' + name + ' <' + email + '>\n\n' + message + '\n\nOpen the Contacts sheet to manage messages.' });
  } catch (e) { console.error('Notification failed', e); }
}


/* =========================== 10. ADMIN ACTIONS ============================
   Every function here runs ONLY after requireAdmin_() accepted the token (see section 11).
   Pattern for every change: validate -> write -> audit_() -> bumpCache_().
   Sub-sections: 10a helpers | 10b dashboard | 10c posts | 10d media | 10e services
                 10f gallery | 10g contacts | 10h settings | 10i action table        */

// ---- 10a. helpers
function oneOf_(value, list, label) {
  if (list.indexOf(value) < 0) throw apiError_('INVALID', label + ' is not valid.');
  return value;
}

function byId_(sheetName, id) {                              // finds a row by its ID (first column) or throws NOT_FOUND
  var key = cols_(sheetName)[0].name;
  var hit = readAll_(sheetName).filter(function (r) { return r[key] === id; })[0];
  if (!hit) throw apiError_('NOT_FOUND', 'That item no longer exists. Please refresh the page.');
  return hit;
}

function parseDate_(value) {                                // '' stays '', anything else must be a real date
  if (!value) return '';
  var ms = Date.parse(value);
  if (isNaN(ms)) throw apiError_('INVALID', 'The date is not valid.');
  return new Date(ms).toISOString();
}

// A repeated request with the same requestId (double click, retry) returns the first result instead of saving twice
function once_(data, fn) {
  var id = cleanText_(data.requestId, 80);
  if (!id) return fn();
  var cache = CacheService.getScriptCache(), key = 'op_' + sha256Hex_(id).slice(0, 32), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var result = fn();
  cache.put(key, JSON.stringify(result), 600);
  return result;
}

function paged_(list, data, defaultLimit) {
  var page = Math.max(1, parseInt(data.page, 10) || 1);
  var limit = Math.min(50, Math.max(1, parseInt(data.limit, 10) || defaultLimit));
  var start = (page - 1) * limit;
  return { items: list.slice(start, start + limit), page: page, hasMore: start + limit < list.length, total: list.length };
}

function matches_(q, parts) {                               // case-insensitive search across several text fields
  q = cleanText_(q, 100).toLowerCase();
  return !q || parts.join(' ').toLowerCase().indexOf(q) >= 0;
}

function newestFirst_(key) { return function (a, b) { return Date.parse(b[key]) - Date.parse(a[key]); }; }

function finishChange_(adminId, action, type, id, details) { audit_(adminId, action, type, id, details); bumpCache_(); }

// Media details for admin screens (more than the public version, but still no private data)
function adminMedia_(m) {
  var o = publicMedia_(m);
  if (o.type === 'image' && m.source === 'drive' && safeId_(m.drive_file_id)) o.thumb_url = driveThumb_(safeId_(m.thumb_file_id) || safeId_(m.drive_file_id), 480);   // small previews keep admin screens fast
  o.source = m.source; o.file_name = m.file_name; o.status = m.status; o.uploaded_at = m.uploaded_at;
  o.caption = m.caption; o.alt_text = m.alt_text;
  return o;
}

function requireMediaIds_(ids) {                            // every id must be an existing, active media item
  var map = activeMediaMap_();
  ids.forEach(function (id) { if (!map[id]) throw apiError_('INVALID', 'One of the chosen photos or videos no longer exists.'); });
}

function optionalMediaId_(id) { id = cleanText_(id, 40); if (id) requireMediaIds_([id]); return id; }

// ---- 10b. dashboard
function adminDashboard_() {
  var posts = readAll_('Posts'), contacts = readAll_('Contacts');
  return {
    publishedPosts: posts.filter(function (p) { return p.status === 'published'; }).length,
    draftPosts: posts.filter(function (p) { return p.status === 'draft'; }).length,
    scheduledPosts: posts.filter(function (p) { return p.status === 'scheduled'; }).length,
    services: readAll_('Services').length,
    galleryItems: readAll_('Gallery').length,
    unreadMessages: contacts.filter(function (c) { return c.status === 'unread'; }).length,
    recentContacts: contacts.sort(newestFirst_('submitted_at')).slice(0, 5).map(function (c) {
      return { contact_id: c.contact_id, name: c.name, subject: c.subject, status: c.status, submitted_at: c.submitted_at, preview: c.message.slice(0, 120) };
    }),
    recentActivity: readAll_('AuditLogs').sort(newestFirst_('timestamp')).slice(0, 8).map(function (l) {
      return { timestamp: l.timestamp, action: l.action, entity_type: l.entity_type };
    })
  };
}

// ---- 10c. posts
function postMediaOf_(postId) {                              // media of one post, in order
  var map = activeMediaMap_();
  return readAll_('PostMedia').filter(function (l) { return l.post_id === postId; }).sort(bySort_)
    .map(function (l) { return map[l.media_id] ? adminMedia_(map[l.media_id]) : null; }).filter(Boolean);
}

// data: { page, limit, q, status, category }
function postsList_(d) {
  var all = readAll_('Posts'), cats = [];
  all.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
  var status = cleanText_(d.status, 20), category = cleanText_(d.category, 60);
  var list = all.filter(function (p) {
    return (!status || p.status === status) && (!category || p.category === category) && matches_(d.q, [p.title, p.caption]);
  }).sort(function (a, b) { return Date.parse(b.publish_at || b.created_at) - Date.parse(a.publish_at || a.created_at); });
  var res = paged_(list, d, 10), counts = {};
  readAll_('PostMedia').forEach(function (l) { counts[l.post_id] = (counts[l.post_id] || 0) + 1; });
  res.items = res.items.map(function (p) { p.media_count = counts[p.post_id] || 0; return p; });
  res.categories = cats;
  return res;
}

function postsGet_(d) {
  var post = byId_('Posts', cleanText_(d.post_id, 40));
  post.media = postMediaOf_(post.post_id);
  return post;
}

// data: { post_id?, title, caption, category, status, is_featured, publish_at, media_ids[], requestId }
function postsSave_(d, adminId) {
  return once_(d, function () {
    var title = cleanText_(d.title, 150), caption = cleanText_(d.caption, 5000, true), category = cleanText_(d.category, 60);
    var status = oneOf_(d.status, ['draft', 'published', 'scheduled'], 'The status');
    var ids = Array.isArray(d.media_ids) ? d.media_ids.map(function (x) { return cleanText_(x, 40); }).slice(0, 20) : [];
    requireMediaIds_(ids);
    if (!title && !caption && !ids.length) throw apiError_('INVALID', 'A post needs a title, some text, or a photo or video.');
    var publishAt = parseDate_(d.publish_at);
    if (status === 'scheduled' && !publishAt) throw apiError_('INVALID', 'Choose the date and time for a scheduled post.');
    if (status === 'published' && !publishAt) publishAt = nowIso_();

    var now = nowIso_(), isNew = !d.post_id, id;
    if (isNew) {
      id = uid_('pst');
      appendRow_('Posts', { post_id: id, title: title, caption: caption, category: category, status: status, is_featured: toBool_(d.is_featured),
        publish_at: publishAt, created_at: now, updated_at: now, created_by: adminId });
    } else {
      id = byId_('Posts', cleanText_(d.post_id, 40)).post_id;
      updateRowById_('Posts', id, { title: title, caption: caption, category: category, status: status, is_featured: toBool_(d.is_featured),
        publish_at: publishAt, updated_at: now });
    }
    deleteRowsWhere_('PostMedia', 'post_id', id);              // links only: the media files themselves are never touched
    ids.forEach(function (mid, i) { appendRow_('PostMedia', { post_id: id, media_id: mid, sort_order: i + 1 }); });
    finishChange_(adminId, isNew ? 'post_create' : 'post_update', 'post', id, status);
    return { post_id: id };
  });
}

function postsSetStatus_(d, adminId) {
  var post = byId_('Posts', cleanText_(d.post_id, 40)), status = oneOf_(d.status, ['draft', 'published', 'scheduled'], 'The status');
  var patch = { status: status, updated_at: nowIso_() };
  if (status === 'published' && !post.publish_at) patch.publish_at = nowIso_();
  if (status === 'scheduled' && !(Date.parse(post.publish_at) > Date.now())) throw apiError_('INVALID', 'Edit the post to choose a future date for scheduling.');
  updateRowById_('Posts', post.post_id, patch);
  finishChange_(adminId, 'post_status', 'post', post.post_id, status);
  return { post_id: post.post_id, status: status };
}

function postsSetFeatured_(d, adminId) {
  var post = byId_('Posts', cleanText_(d.post_id, 40));
  updateRowById_('Posts', post.post_id, { is_featured: toBool_(d.is_featured), updated_at: nowIso_() });
  finishChange_(adminId, 'post_featured', 'post', post.post_id, String(toBool_(d.is_featured)));
  return { post_id: post.post_id, is_featured: toBool_(d.is_featured) };
}

// Deleting a post removes its links to media, never the media itself (other posts may use it)
function postsDelete_(d, adminId) {
  var post = byId_('Posts', cleanText_(d.post_id, 40));
  deleteRowsWhere_('PostMedia', 'post_id', post.post_id);
  deleteRowsWhere_('Posts', 'post_id', post.post_id);
  finishChange_(adminId, 'post_delete', 'post', post.post_id, '');
  return { deleted: true };
}

// ---- 10d. media: links, uploads (photos and videos), replace, delete
function usageCounts_() {
  var n = {};
  var add = function (id) { if (id) n[id] = (n[id] || 0) + 1; };
  readAll_('PostMedia').forEach(function (l) { add(l.media_id); });
  readAll_('Gallery').forEach(function (g) { add(g.media_id); });
  readAll_('Services').forEach(function (s) { add(s.image_media_id); });
  readAll_('Settings').forEach(function (s) { if (s.key === 'logo_media_id' || s.key === 'hero_media_id') add(s.value); });
  return n;
}

function mediaUsage_(id) {
  var postIds = readAll_('PostMedia').filter(function (l) { return l.media_id === id; }).map(function (l) { return l.post_id; });
  var out = {
    posts: readAll_('Posts').filter(function (p) { return postIds.indexOf(p.post_id) >= 0; }).map(function (p) { return p.title || p.caption.slice(0, 40) || p.post_id; }),
    gallery: readAll_('Gallery').filter(function (g) { return g.media_id === id; }).map(function (g) { return g.title || g.gallery_id; }),
    services: readAll_('Services').filter(function (s) { return s.image_media_id === id; }).map(function (s) { return s.title; }),
    settings: readAll_('Settings').filter(function (s) { return (s.key === 'logo_media_id' || s.key === 'hero_media_id') && s.value === id; }).map(function (s) { return s.key === 'logo_media_id' ? 'Logo' : 'Hero image'; })
  };
  out.total = out.posts.length + out.gallery.length + out.services.length + out.settings.length;
  return out;
}

// data: { page, limit, q, type }
function mediaList_(d) {
  var type = cleanText_(d.type, 10), counts = usageCounts_();
  var list = readAll_('Media').filter(function (m) {
    return m.status === 'active' && (!type || m.type === type) && matches_(d.q, [m.caption, m.alt_text, m.file_name, m.external_url]);
  }).sort(newestFirst_('uploaded_at'));
  var res = paged_(list, d, 24);
  res.items = res.items.map(function (m) { var o = adminMedia_(m); o.used_count = counts[m.media_id] || 0; return o; });
  return res;
}

// data: { type: 'image'|'video', url, caption, alt_text, requestId }. Supports YouTube, Vimeo, Google Drive and other links.
function mediaAddLink_(d, adminId) {
  return once_(d, function () {
    var type = oneOf_(d.type, ['image', 'video'], 'The media type'), link = safeHttp_(cleanText_(d.url, 500));
    if (!link) throw apiError_('INVALID', 'Please paste a full link that starts with http:// or https://');
    var source = 'external', driveId = '';
    var m = link.match(/(?:drive|docs)\.google\.com\/(?:file\/(?:u\/\d+\/)?d\/|open\?(?:[^#]*&)?id=|uc\?(?:[^#]*&)?id=)([\w-]+)/);
    if (type === 'video' && /youtu\.?be/i.test(link)) source = 'youtube';
    else if (type === 'video' && /vimeo\.com/i.test(link)) source = 'vimeo';
    else if (type === 'video' && m) { source = 'drive'; driveId = m[1]; }
    var id = uid_('med');
    appendRow_('Media', { media_id: id, type: type, source: source, drive_file_id: driveId, external_url: driveId ? '' : link,
      caption: cleanText_(d.caption, 300), alt_text: cleanText_(d.alt_text, 200), status: 'active', uploaded_at: nowIso_(), uploaded_by: adminId });
    finishChange_(adminId, 'media_add_link', 'media', id, source);
    return { media_id: id };
  });
}

function mediaUpdate_(d, adminId) {
  var m = byId_('Media', cleanText_(d.media_id, 40));
  updateRowById_('Media', m.media_id, { caption: cleanText_(d.caption, 300), alt_text: cleanText_(d.alt_text, 200) });
  finishChange_(adminId, 'media_update', 'media', m.media_id, '');
  return { media_id: m.media_id };
}

function mediaUsageAction_(d) { return mediaUsage_(byId_('Media', cleanText_(d.media_id, 40)).media_id); }

// Refuses to delete media that is still used anywhere
function mediaDelete_(d, adminId) {
  var m = byId_('Media', cleanText_(d.media_id, 40)), use = mediaUsage_(m.media_id);
  if (use.total > 0) {
    var where = [].concat(use.posts.map(function (x) { return 'post "' + x + '"'; }), use.gallery.map(function (x) { return 'gallery "' + x + '"'; }),
      use.services.map(function (x) { return 'service "' + x + '"'; }), use.settings).slice(0, 5).join(', ');
    throw apiError_('IN_USE', 'This file is still used in: ' + where + '. Remove it there first.');
  }
  deleteRowsWhere_('Media', 'media_id', m.media_id);
  trashIfOurs_(m.drive_file_id); trashIfOurs_(m.thumb_file_id);       // removes the uploaded files from Drive (only files inside our media folder)
  finishChange_(adminId, 'media_delete', 'media', m.media_id, '');
  return { deleted: true };
}

// ---- 10d-2. Google Drive storage for uploads
// All uploads live in ONE Drive folder created by 'Set up media storage'. Each file is shared as "anyone with the link: viewer"
// so the public website can show it. The folder itself stays private.
function setupMediaFolder() {
  var props = PropertiesService.getScriptProperties(), id = props.getProperty('MEDIA_FOLDER_ID');
  if (id) { try { if (!DriveApp.getFolderById(id).isTrashed()) return id; } catch (e) { /* folder is gone: create a new one */ } }
  id = DriveApp.createFolder(CONFIG.MEDIA_FOLDER_NAME).getId();
  props.setProperty('MEDIA_FOLDER_ID', id);
  return id;
}

function mediaFolder_() {
  var id = PropertiesService.getScriptProperties().getProperty('MEDIA_FOLDER_ID');
  if (!id) throw apiError_('SETUP', 'Media storage is not set up yet. Run: Authentic Admin > 3. Set up media storage.');
  try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* handled below */ }
  throw apiError_('SETUP', 'The media folder in Google Drive is missing. Run: Authentic Admin > 3. Set up media storage.');
}

function isOurs_(file, folderId) {                       // true only for files directly inside our media folder
  var parents = file.getParents();
  while (parents.hasNext()) if (parents.next().getId() === folderId) return true;
  return false;
}

// Moves a Drive file to the trash, but ONLY if it lives in our media folder (a Drive link the admin pasted is never touched)
function trashIfOurs_(fileId) {
  fileId = safeId_(fileId);
  var folderId = PropertiesService.getScriptProperties().getProperty('MEDIA_FOLDER_ID');
  if (!fileId || !folderId) return false;
  try { var f = DriveApp.getFileById(fileId); if (isOurs_(f, folderId)) { f.setTrashed(true); return true; } } catch (e) { console.error('Trash failed', e); }
  return false;
}

function shareFile_(file) {
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); }
  catch (e) {
    file.setTrashed(true);
    throw apiError_('SHARING', 'Google Drive would not make the file visible to your visitors. A Google Workspace account may block public links.');
  }
}

function saveDriveFile_(folder, bytes, mime, name) {
  var file = folder.createFile(Utilities.newBlob(bytes, mime, name));
  shareFile_(file);
  return file;
}

// Real file type check from the first bytes (the browser's claim is not trusted). SVG is deliberately NOT allowed.
function sniffImage_(b) {
  if (!b || b.length < 12) return '';
  var u = function (i) { return b[i] < 0 ? b[i] + 256 : b[i]; };
  if (u(0) === 0xFF && u(1) === 0xD8 && u(2) === 0xFF) return 'image/jpeg';
  if (u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4E && u(3) === 0x47) return 'image/png';
  if (u(0) === 0x52 && u(1) === 0x49 && u(2) === 0x46 && u(3) === 0x46 && u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50) return 'image/webp';
  return '';
}

function decodeUpload_(b64, maxBytes, label) {
  if (typeof b64 !== 'string' || !b64) throw apiError_('INVALID', label + ' is missing.');
  if (b64.length > Math.ceil(maxBytes * 4 / 3) + 8) throw apiError_('TOO_LARGE', label + ' is too large.');
  var bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (e) { throw apiError_('INVALID', label + ' could not be read.'); }
  if (bytes.length > maxBytes) throw apiError_('TOO_LARGE', label + ' is too large.');
  return bytes;
}

function cleanFileName_(name) {                          // letters, digits, - and _ only, no extension, max 60 characters
  var base = cleanText_(name, 120).replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return base || 'file';
}

function clampInt_(v, max) { return Math.min(max, Math.max(0, parseInt(v, 10) || 0)); }

// New media row, or (when d.media_id is given) the SAME media_id gets a new file so every post using it updates at once
function saveMediaRecord_(d, adminId, fields, type, newFileIds) {
  try {
    if (d.media_id) {
      var old = byId_('Media', cleanText_(d.media_id, 40));
      if (old.type !== type) throw apiError_('INVALID', 'A photo can only be replaced by a photo, and a video by a video.');
      var patch = Object.assign({}, fields, { uploaded_at: nowIso_(), uploaded_by: adminId });
      updateRowById_('Media', old.media_id, patch);
      trashIfOurs_(old.drive_file_id); trashIfOurs_(old.thumb_file_id);   // old files go to the Drive trash
      finishChange_(adminId, 'media_replace', 'media', old.media_id, type);
      return { media_id: old.media_id };
    }
    var id = uid_('med');
    appendRow_('Media', Object.assign({ media_id: id, status: 'active', uploaded_at: nowIso_(), uploaded_by: adminId,
      caption: cleanText_(d.caption, 300), alt_text: cleanText_(d.alt_text, 200) }, fields, { type: type }));
    finishChange_(adminId, 'media_upload', 'media', id, type);
    return { media_id: id };
  } catch (e) {
    newFileIds.forEach(trashIfOurs_);                    // do not leave unused files behind when saving failed
    throw e;
  }
}

// ---- photos: the browser already resized them and made a thumbnail
// data: { file_name, data (base64), thumb (base64), width, height, caption, alt_text, media_id? (replace), requestId }
function mediaUploadImage_(d, adminId) {
  return once_(d, function () {
    var folder = mediaFolder_();
    var main = decodeUpload_(d.data, CONFIG.MAX_IMAGE_BYTES, 'The photo'), mime = sniffImage_(main);
    if (!mime) throw apiError_('INVALID', 'Only JPEG, PNG and WebP photos are allowed.');
    var thumb = d.thumb ? decodeUpload_(d.thumb, CONFIG.MAX_THUMB_BYTES, 'The thumbnail') : null, thumbMime = thumb ? sniffImage_(thumb) : '';
    if (thumb && !thumbMime) throw apiError_('INVALID', 'The thumbnail is not a valid image.');
    var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }, base = cleanFileName_(d.file_name), stamp = uid_('f');

    var file = saveDriveFile_(folder, main, mime, stamp + '_' + base + '.' + ext[mime]), ids = [file.getId()], thumbId = '';
    if (thumb) { var tf = saveDriveFile_(folder, thumb, thumbMime, stamp + '_thumb.' + ext[thumbMime]); thumbId = tf.getId(); ids.push(thumbId); }
    return saveMediaRecord_(d, adminId, { source: 'drive', drive_file_id: file.getId(), thumb_file_id: thumbId, external_url: '',
      file_name: base + '.' + ext[mime], mime_type: mime, size_bytes: main.length, width: clampInt_(d.width, 20000), height: clampInt_(d.height, 20000) }, 'image', ids);
  });
}

// ---- videos, step 1: ask Google Drive for a private upload address. The browser then sends the video straight to Drive
// (a normal Apps Script request cannot carry big files). data: { file_name, mime_type, size, origin, media_id? }
function mediaStartVideoUpload_(d) {
  var folder = mediaFolder_();
  var mime = cleanText_(d.mime_type, 60);
  if (!VIDEO_TYPES.hasOwnProperty(mime)) throw apiError_('INVALID', 'Only MP4, WebM and MOV videos can be uploaded.');
  var size = Number(d.size);
  if (!(size > 0) || size > CONFIG.MAX_VIDEO_MB * 1048576) throw apiError_('TOO_LARGE', 'The video is larger than ' + CONFIG.MAX_VIDEO_MB + ' MB. Upload it to YouTube (unlisted) and use "Add link" instead.');
  var origin = cleanText_(d.origin, 100);
  if (CONFIG.UPLOAD_ORIGINS.indexOf(origin) < 0) throw apiError_('ORIGIN', 'This website address (' + origin + ') is not allowed to upload videos. Add it to UPLOAD_ORIGINS in Code.gs.');
  if (d.media_id && byId_('Media', cleanText_(d.media_id, 40)).type !== 'video') throw apiError_('INVALID', 'A video can only replace a video.');
  var name = uid_('f') + '_' + cleanFileName_(d.file_name) + '.' + VIDEO_TYPES[mime];
  return { uploadUrl: startDriveUpload_(name, mime, size, folder.getId(), origin) };
}

function startDriveUpload_(name, mime, size, folderId, origin) {
  var url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id';
  var options = function (withOrigin) {
    var headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) };
    if (withOrigin && origin) headers.Origin = origin;             // lets the browser (on this origin) talk to Drive directly
    return { method: 'post', contentType: 'application/json; charset=UTF-8', headers: headers, muteHttpExceptions: true,
             payload: JSON.stringify({ name: name, parents: [folderId] }) };
  };
  var res;
  try { res = UrlFetchApp.fetch(url, options(true)); } catch (e) { res = UrlFetchApp.fetch(url, options(false)); }
  var headers = res.getAllHeaders(), location = headers.Location || headers.location;
  if (res.getResponseCode() !== 200 || !location) {
    console.error('Drive upload start failed', res.getResponseCode(), String(res.getContentText()).slice(0, 300));
    throw apiError_('UPLOAD_INIT', 'Google Drive would not start the upload (code ' + res.getResponseCode() + '). Use "Add link" for this video instead.');
  }
  return String(location);
}

// ---- videos, SLOWER ROUTE (works from any address, including a page opened as file://):
// the browser sends the video in parts to Apps Script, and Apps Script passes each part on to Google Drive.
// data (start): { file_name, mime_type, size, media_id? }
var RELAY_CHUNK_BYTES = 6 * 262144;                      // Drive needs every part (except the last) to be a multiple of 256 KB

function mediaStartVideoRelay_(d) {
  var folder = mediaFolder_(), mime = cleanText_(d.mime_type, 60);
  if (!VIDEO_TYPES.hasOwnProperty(mime)) throw apiError_('INVALID', 'Only MP4, WebM and MOV videos can be uploaded.');
  var size = Number(d.size);
  if (!(size > 0) || size > CONFIG.MAX_RELAY_MB * 1048576) throw apiError_('TOO_LARGE', 'This route accepts videos up to ' + CONFIG.MAX_RELAY_MB + ' MB. Open the admin at http://localhost/... or from your website address for larger videos, or use "Add link".');
  if (d.media_id && byId_('Media', cleanText_(d.media_id, 40)).type !== 'video') throw apiError_('INVALID', 'A video can only replace a video.');
  var name = uid_('f') + '_' + cleanFileName_(d.file_name) + '.' + VIDEO_TYPES[mime];
  var sessionUrl = startDriveUpload_(name, mime, size, folder.getId(), '');
  var uploadId = uid_('up');
  CacheService.getScriptCache().put('relay_' + uploadId, JSON.stringify({ url: sessionUrl, size: size, mime: mime, next: 0 }), 21600);
  return { uploadId: uploadId, chunkBytes: RELAY_CHUNK_BYTES };
}

// data: { upload_id, offset (byte where this part starts), data (base64 of this part) }
function mediaVideoChunk_(d) {
  var cache = CacheService.getScriptCache(), key = 'relay_' + cleanText_(d.upload_id, 40), raw = cache.get(key);
  if (!raw) throw apiError_('UPLOAD_FAILED', 'This upload expired. Please start it again.');
  var s = JSON.parse(raw), offset = Number(d.offset);
  if (offset < s.next) return { done: false, next: s.next };             // this part was already received (a retry)
  if (offset !== s.next) throw apiError_('INVALID', 'The parts arrived in the wrong order. Please start the upload again.');
  var bytes = decodeUpload_(d.data, RELAY_CHUNK_BYTES, 'The video part'), end = offset + bytes.length, last = end === s.size;
  if (end > s.size || (!last && bytes.length % 262144 !== 0)) throw apiError_('INVALID', 'The video part has the wrong size.');
  var res = UrlFetchApp.fetch(s.url, { method: 'put', payload: bytes, contentType: s.mime, muteHttpExceptions: true,
    headers: { 'Content-Range': 'bytes ' + offset + '-' + (end - 1) + '/' + s.size } });
  var code = res.getResponseCode();
  if (code === 308 && !last) { s.next = end; cache.put(key, JSON.stringify(s), 21600); return { done: false, next: end }; }
  if ((code === 200 || code === 201) && last) {
    cache.remove(key);
    var fileId; try { fileId = safeId_(JSON.parse(res.getContentText()).id); } catch (e) { fileId = ''; }
    if (!fileId) throw apiError_('UPLOAD_FAILED', 'Google Drive finished, but its answer was not understood. Please check the media folder.');
    return { done: true, file_id: fileId };
  }
  console.error('Relay part failed', code, String(res.getContentText()).slice(0, 200));
  throw apiError_('UPLOAD_FAILED', 'Google Drive stopped the upload (code ' + code + '). Please try again, or use "Add link".');
}

// ---- videos, step 2: the browser finished sending the file to Drive; check it and record it
// data: { file_id, thumb (base64 poster, optional), file_name, caption, alt_text, media_id?, requestId }
function mediaFinishVideoUpload_(d, adminId) {
  return once_(d, function () {
    var folder = mediaFolder_(), fileId = safeId_(d.file_id), file;
    if (!fileId) throw apiError_('INVALID', 'The uploaded file could not be identified.');
    var existing = readAll_('Media').filter(function (m) { return m.drive_file_id === fileId; })[0];
    if (existing) return { media_id: existing.media_id };                 // same upload reported twice
    try { file = DriveApp.getFileById(fileId); } catch (e) { throw apiError_('UPLOAD_FAILED', 'The video was not found in Google Drive. Please upload it again.'); }
    if (!isOurs_(file, folder.getId())) throw apiError_('INVALID', 'That file is not in the media folder.');
    var mime = file.getMimeType();
    if (!VIDEO_TYPES.hasOwnProperty(mime) || file.getSize() > CONFIG.MAX_VIDEO_MB * 1048576) {
      file.setTrashed(true);
      throw apiError_('INVALID', 'The uploaded file is not an allowed video (MP4, WebM or MOV, up to ' + CONFIG.MAX_VIDEO_MB + ' MB).');
    }
    shareFile_(file);
    var ids = [fileId], thumbId = '';
    if (d.thumb) {                                                        // poster picture taken from the video by the browser
      var thumb = decodeUpload_(d.thumb, CONFIG.MAX_THUMB_BYTES, 'The video picture'), tm = sniffImage_(thumb);
      if (tm) { thumbId = saveDriveFile_(folder, thumb, tm, uid_('f') + '_poster.jpg').getId(); ids.push(thumbId); }
    }
    return saveMediaRecord_(d, adminId, { source: 'drive', drive_file_id: fileId, thumb_file_id: thumbId, external_url: '',
      file_name: cleanFileName_(d.file_name) + '.' + VIDEO_TYPES[mime], mime_type: mime, size_bytes: file.getSize(), width: 0, height: 0 }, 'video', ids);
  });
}

// ---- 10e. services
function servicesList_() {
  var media = activeMediaMap_();
  return readAll_('Services').sort(bySort_).map(function (s) { s.image = media[s.image_media_id] ? adminMedia_(media[s.image_media_id]) : null; return s; });
}

function servicesSave_(d, adminId) {
  return once_(d, function () {
    var title = cleanText_(d.title, 100);
    if (!title) throw apiError_('INVALID', 'Please enter a service title.');
    var link = cleanText_(d.link_url, 300);
    if (link && !safeHttp_(link)) throw apiError_('INVALID', 'The link must start with http:// or https://');
    var row = { title: title, description: cleanText_(d.description, 600, true), icon: cleanText_(d.icon, 8), image_media_id: optionalMediaId_(d.image_media_id),
      link_url: link, status: oneOf_(d.status, ['published', 'hidden'], 'The status'), updated_at: nowIso_() };
    var id, isNew = !d.service_id;
    if (isNew) {
      id = uid_('svc');
      var top = readAll_('Services').reduce(function (m, s) { return Math.max(m, s.sort_order); }, 0);
      row.service_id = id; row.sort_order = top + 1;
      appendRow_('Services', row);
    } else {
      id = byId_('Services', cleanText_(d.service_id, 40)).service_id;
      updateRowById_('Services', id, row);
    }
    finishChange_(adminId, isNew ? 'service_create' : 'service_update', 'service', id, row.status);
    return { service_id: id };
  });
}

function servicesDelete_(d, adminId) {
  var s = byId_('Services', cleanText_(d.service_id, 40));
  deleteRowsWhere_('Services', 'service_id', s.service_id);
  finishChange_(adminId, 'service_delete', 'service', s.service_id, '');
  return { deleted: true };
}

// Saves a new order. data.ids = IDs in the wanted order.
function reorder_(sheetName, idKey, d, adminId, auditAction) {
  var ids = Array.isArray(d.ids) ? d.ids.map(function (x) { return cleanText_(x, 40); }) : [];
  var existing = readAll_(sheetName).map(function (r) { return r[idKey]; });
  if (ids.length !== existing.length || ids.some(function (id) { return existing.indexOf(id) < 0; }))
    throw apiError_('INVALID', 'The list changed. Please refresh the page and try again.');
  ids.forEach(function (id, i) { updateRowById_(sheetName, id, { sort_order: i + 1 }); });
  finishChange_(adminId, auditAction, sheetName.toLowerCase(), '', '');
  return { reordered: true };
}

// ---- 10f. gallery
function galleryList_() {
  var media = activeMediaMap_();
  return readAll_('Gallery').sort(bySort_).map(function (g) { g.media = media[g.media_id] ? adminMedia_(media[g.media_id]) : null; return g; });
}

function gallerySave_(d, adminId) {
  return once_(d, function () {
    var mediaId = cleanText_(d.media_id, 40);
    if (!mediaId) throw apiError_('INVALID', 'Please choose a photo or video.');
    requireMediaIds_([mediaId]);
    var row = { media_id: mediaId, title: cleanText_(d.title, 100), description: cleanText_(d.description, 300), category: cleanText_(d.category, 60),
      status: oneOf_(d.status, ['published', 'hidden'], 'The status'), updated_at: nowIso_() };
    var id, isNew = !d.gallery_id;
    if (isNew) {
      id = uid_('gal');
      var top = readAll_('Gallery').reduce(function (m, g) { return Math.max(m, g.sort_order); }, 0);
      row.gallery_id = id; row.sort_order = top + 1;
      appendRow_('Gallery', row);
    } else {
      id = byId_('Gallery', cleanText_(d.gallery_id, 40)).gallery_id;
      updateRowById_('Gallery', id, row);
    }
    finishChange_(adminId, isNew ? 'gallery_create' : 'gallery_update', 'gallery', id, row.status);
    return { gallery_id: id };
  });
}

function galleryDelete_(d, adminId) {            // removes the gallery entry only, not the media file
  var g = byId_('Gallery', cleanText_(d.gallery_id, 40));
  deleteRowsWhere_('Gallery', 'gallery_id', g.gallery_id);
  finishChange_(adminId, 'gallery_delete', 'gallery', g.gallery_id, '');
  return { deleted: true };
}

// ---- 10g. contact messages
function contactsList_(d) {
  var status = cleanText_(d.status, 10);
  var list = readAll_('Contacts').filter(function (c) {
    return (!status || c.status === status) && matches_(d.q, [c.name, c.email, c.subject, c.message]);
  }).sort(newestFirst_('submitted_at'));
  return paged_(list, d, 10);
}

function contactsSetRead_(d, adminId) {
  var c = byId_('Contacts', cleanText_(d.contact_id, 40)), status = oneOf_(d.status, ['read', 'unread'], 'The status');
  updateRowById_('Contacts', c.contact_id, { status: status });
  audit_(adminId, 'contact_' + status, 'contact', c.contact_id, '');
  return { contact_id: c.contact_id, status: status };
}

function contactsDelete_(d, adminId) {
  var c = byId_('Contacts', cleanText_(d.contact_id, 40));
  deleteRowsWhere_('Contacts', 'contact_id', c.contact_id);
  audit_(adminId, 'contact_delete', 'contact', c.contact_id, '');
  return { deleted: true };
}

// ---- 10h. settings
var URL_SETTINGS = ['facebook_url', 'instagram_url', 'linkedin_url', 'youtube_url'];
var NAV_KEYS = ['home', 'about', 'services', 'posts', 'gallery', 'videos', 'contact'];
var LONG_SETTINGS = { about_text: 5000, mission: 1000, vision: 1000, values: 1000, achievements: 2000, hero_text: 400, about_short: 400 };

function settingsGet_() {
  var out = {}, media = activeMediaMap_();
  readAll_('Settings').forEach(function (r) { out[r.key] = r.value; });
  try { out.nav_labels = JSON.parse(out.nav_labels || '{}'); } catch (e) { out.nav_labels = {}; }
  out.logo = media[out.logo_media_id] ? adminMedia_(media[out.logo_media_id]) : null;
  out.hero = media[out.hero_media_id] ? adminMedia_(media[out.hero_media_id]) : null;
  return out;
}

// data.values = { key: value, ... } for any of the known setting keys
function settingsSave_(d, adminId) {
  var v = d.values && typeof d.values === 'object' ? d.values : {}, known = DEFAULT_SETTINGS.map(function (s) { return s[0]; }), clean = {};
  Object.keys(v).forEach(function (k) {
    if (known.indexOf(k) < 0) throw apiError_('INVALID', 'Unknown setting: ' + k);
    var val = v[k];
    if (k === 'nav_labels') {
      var labels = {};
      NAV_KEYS.forEach(function (n) { labels[n] = cleanText_(val && val[n], 20) || n; });
      clean[k] = JSON.stringify(labels);
    } else if (URL_SETTINGS.indexOf(k) >= 0) {
      var u = cleanText_(val, 300);
      if (u && !safeHttp_(u)) throw apiError_('INVALID', 'The link for ' + k.replace('_url', '') + ' must start with http:// or https://');
      clean[k] = u;
    } else if (k === 'logo_media_id' || k === 'hero_media_id') {
      clean[k] = optionalMediaId_(val);
    } else if (k === 'notify_on_contact') {
      clean[k] = toBool_(val) ? 'true' : 'false';
    } else if (k === 'email' || k === 'notify_email') {
      var mail = cleanText_(val, 150);
      if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) throw apiError_('INVALID', 'The email address is not valid.');
      clean[k] = mail;
    } else {
      clean[k] = cleanText_(val, LONG_SETTINGS[k] || 300, !!LONG_SETTINGS[k]);
    }
  });
  var existing = {};
  readAll_('Settings').forEach(function (r) { existing[r.key] = true; });
  Object.keys(clean).forEach(function (k) {
    if (existing[k]) updateRowById_('Settings', k, { value: clean[k], updated_at: nowIso_() });
    else appendRow_('Settings', { key: k, value: clean[k], group: 'general', updated_at: nowIso_() });
  });
  finishChange_(adminId, 'settings_save', 'settings', '', Object.keys(clean).join(', '));
  return { saved: Object.keys(clean).length };
}

// Actions that may carry a big body (photos). Every other action is limited to CONFIG.MAX_BODY_CHARS.
var UPLOAD_ACTIONS = { 'media.uploadImage': true, 'media.finishVideoUpload': true, 'media.videoChunk': true };

// ---- 10i. action table: the router (section 11) looks every admin action up here
var ADMIN_ACTIONS = {
  'admin.getDashboard': adminDashboard_,
  'posts.list': postsList_, 'posts.get': postsGet_, 'posts.save': postsSave_, 'posts.delete': postsDelete_,
  'posts.setStatus': postsSetStatus_, 'posts.setFeatured': postsSetFeatured_,
  'media.uploadImage': mediaUploadImage_, 'media.startVideoUpload': mediaStartVideoUpload_, 'media.startVideoRelay': mediaStartVideoRelay_, 'media.videoChunk': mediaVideoChunk_, 'media.finishVideoUpload': mediaFinishVideoUpload_,
  'media.list': mediaList_, 'media.addLink': mediaAddLink_, 'media.update': mediaUpdate_, 'media.usage': mediaUsageAction_, 'media.delete': mediaDelete_,
  'services.list': servicesList_, 'services.save': servicesSave_, 'services.delete': servicesDelete_,
  'services.reorder': function (d, a) { return reorder_('Services', 'service_id', d, a, 'service_reorder'); },
  'gallery.list': galleryList_, 'gallery.save': gallerySave_, 'gallery.delete': galleryDelete_,
  'gallery.reorder': function (d, a) { return reorder_('Gallery', 'gallery_id', d, a, 'gallery_reorder'); },
  'contacts.list': contactsList_, 'contacts.setRead': contactsSetRead_, 'contacts.delete': contactsDelete_,
  'settings.get': settingsGet_, 'settings.save': settingsSave_
};


/* ========================= 11. REQUEST ROUTER =============================
   doGet  : PUBLIC, read-only. Example:  <web-app-url>?action=getPosts&page=1
   doPost : body is JSON { action, token, data }. Only 'submitContact' and 'login'
            work without a token. Everything else needs a valid admin token.   */
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    switch (p.action) {
      case 'getHome':     return ok_(getHome_());
      case 'getSettings': return ok_(getSettings_());
      case 'getServices': return ok_(getServices_());
      case 'getPosts':    return ok_(getPosts_(p));
      case 'getGallery':  return ok_(getGallery_(p.kind === 'photo' || p.kind === 'video' ? p.kind : ''));
      default: throw apiError_('NOT_FOUND', 'Unknown action.');
    }
  } catch (err) { return failFrom_(err); }
}

function doPost(e) {
  try {
    var raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > CONFIG.MAX_UPLOAD_BODY_CHARS) throw apiError_('TOO_LARGE', 'The request is too large.');
    var req;
    try { req = JSON.parse(raw); } catch (x) { throw apiError_('BAD_REQUEST', 'Invalid request.'); }
    if (!req || typeof req.action !== 'string') throw apiError_('BAD_REQUEST', 'Invalid request.');
    if (raw.length > CONFIG.MAX_BODY_CHARS && !UPLOAD_ACTIONS.hasOwnProperty(req.action)) throw apiError_('TOO_LARGE', 'The request is too large.');
    var data = req.data || {};

    // ---- no token needed
    if (req.action === 'submitContact') return ok_(submitContact_(data));
    if (req.action === 'login') return ok_(login_(data));

    // ---- admin only: the token is verified before ANYTHING else happens
    var adminId = requireAdmin_(req.token);
    if (req.action === 'ping') return ok_({ adminId: adminId });
    if (req.action === 'logout') { logout_(req.token, adminId); return ok_({ loggedOut: true }); }
    if (!ADMIN_ACTIONS.hasOwnProperty(req.action)) throw apiError_('NOT_FOUND', 'Unknown action.');
    return ok_(ADMIN_ACTIONS[req.action](data, adminId));
  } catch (err) { return failFrom_(err); }
}


/* ======================== 12. SETUP + SHEET MENU ==========================
   A menu called "Authentic Admin" appears in the spreadsheet (reload the sheet once).  */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Authentic Admin')
    .addItem('1. Set up database', 'menuSetup')
    .addItem('2. Set admin password', 'menuSetPassword')
    .addItem('3. Set up media storage (Google Drive)', 'menuMediaFolder')
    .addItem('4. Add sample data (optional)', 'menuSampleData')
    .addSeparator()
    .addItem('Check my setup', 'menuCheck')
    .addItem('Back up the database', 'menuBackup')
    .addSeparator()
    .addItem('Unlock admin login', 'menuUnlock')
    .addToUi();
}

// Creates every sheet with its header row. Safe to run again: existing data is never erased.
function setupDatabase() {
  var ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    var cols = cols_(name), sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, cols.length).setValues([cols.map(function (c) { return c.name; })]);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');      // plain text: stops Sheets from changing dates and IDs
    sh.getRange(1, 1, 1, cols.length).setFontWeight('bold').setBackground('#e6eced');
    sh.setFrozenRows(1);
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);

  if (readAll_('Settings').length === 0)
    DEFAULT_SETTINGS.forEach(function (s) { appendRow_('Settings', { key: s[0], value: s[1], group: s[2], updated_at: nowIso_() }); });
  if (readAll_('Admins').length === 0)
    appendRow_('Admins', { admin_id: 'adm_owner', display_name: 'Owner', role: 'owner', is_active: true, created_at: nowIso_(), last_login_at: '' });
  bumpCache_();
}

// A few records so you can test the public API before the admin dashboard exists
function addSampleData() {
  var now = nowIso_(), tomorrow = new Date(Date.now() + 86400000).toISOString();
  appendRow_('Services', { service_id: uid_('svc'), title: 'Business consulting', description: 'Practical advice to help your business grow.', icon: '💼', sort_order: 1, status: 'published', updated_at: now });
  appendRow_('Services', { service_id: uid_('svc'), title: 'Hidden sample service', description: 'Hidden, so it must NOT appear on the site.', icon: '🔒', sort_order: 2, status: 'hidden', updated_at: now });

  var photoId = uid_('med'), videoId = uid_('med');
  appendRow_('Media', { media_id: photoId, type: 'image', source: 'external', external_url: 'https://picsum.photos/seed/ai-sheet/800/500', alt_text: 'Sample photo', caption: 'Sample photo', status: 'active', uploaded_at: now });
  appendRow_('Media', { media_id: videoId, type: 'video', source: 'youtube', external_url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', alt_text: 'Sample video', status: 'active', uploaded_at: now });

  var live = uid_('pst');
  appendRow_('Posts', { post_id: live, title: 'Welcome', caption: 'Our first post, created from the sample data.', category: 'News', status: 'published', is_featured: true, publish_at: now, created_at: now, updated_at: now, created_by: 'adm_owner' });
  appendRow_('Posts', { post_id: uid_('pst'), title: 'Draft sample', caption: 'A draft must NOT appear on the site.', status: 'draft', publish_at: now, created_at: now, updated_at: now, created_by: 'adm_owner' });
  appendRow_('Posts', { post_id: uid_('pst'), title: 'Scheduled sample', caption: 'Scheduled for tomorrow, so it must NOT appear yet.', status: 'scheduled', publish_at: tomorrow, created_at: now, updated_at: now, created_by: 'adm_owner' });
  appendRow_('PostMedia', { post_id: live, media_id: photoId, sort_order: 1 });

  appendRow_('Gallery', { gallery_id: uid_('gal'), media_id: photoId, title: 'Sample photo', description: 'From the sample data', category: 'Samples', sort_order: 1, status: 'published', updated_at: now });
  appendRow_('Gallery', { gallery_id: uid_('gal'), media_id: videoId, title: 'Sample video', description: 'From the sample data', category: 'Samples', sort_order: 2, status: 'published', updated_at: now });
  bumpCache_();
}

function unlockLogin() { CacheService.getScriptCache().remove('login_fails'); }

// ---- menu handlers (each shows a message box)
function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  try { setupDatabase(); ui.alert('Done', 'All sheets are ready. Next: "2. Set admin password".', ui.ButtonSet.OK); }
  catch (e) { ui.alert('Setup failed', String(e.message || e), ui.ButtonSet.OK); }
}

function menuSetPassword() {
  var ui = SpreadsheetApp.getUi();
  try {
    var admin = firstActiveAdmin_();
    if (!admin) { ui.alert('Run "1. Set up database" first.'); return; }
    var first = ui.prompt('Set admin password', 'Type a new password (at least ' + CONFIG.MIN_PASSWORD_LENGTH + ' characters, 14+ is better).\nNote: the text is visible while you type.', ui.ButtonSet.OK_CANCEL);
    if (first.getSelectedButton() !== ui.Button.OK) return;
    var again = ui.prompt('Confirm password', 'Type the same password again:', ui.ButtonSet.OK_CANCEL);
    if (again.getSelectedButton() !== ui.Button.OK) return;
    if (first.getResponseText() !== again.getResponseText()) { ui.alert('The two passwords are different. Nothing was changed.'); return; }
    setAdminPassword_(admin.admin_id, first.getResponseText());
    unlockLogin();
    ui.alert('Done', 'The admin password is saved. It is stored only as a hash and cannot be read back.', ui.ButtonSet.OK);
  } catch (e) { ui.alert('Could not set password', String(e.message || e), ui.ButtonSet.OK); }
}

function menuMediaFolder() {
  var ui = SpreadsheetApp.getUi();
  try { setupMediaFolder(); ui.alert('Done', 'The Google Drive folder "' + CONFIG.MEDIA_FOLDER_NAME + '" is ready. Uploads are saved there.', ui.ButtonSet.OK); }
  catch (e) { ui.alert('Could not set up media storage', String(e.message || e), ui.ButtonSet.OK); }
}

// ---- production helpers
// Looks at everything the live site needs and reports what is still missing
function checkSetup_() {
  var out = [], props = PropertiesService.getScriptProperties();
  var add = function (label, ok, fix) { out.push({ label: label, ok: !!ok, fix: ok ? '' : fix }); };
  var missing = Object.keys(SCHEMA).filter(function (n) { return !ss_().getSheetByName(n); });
  add('All ' + Object.keys(SCHEMA).length + ' sheets exist', !missing.length, 'Missing: ' + missing.join(', ') + '. Run "1. Set up database".');
  var ready = !missing.length, admin = ready ? firstActiveAdmin_() : null, s = {};
  add('An admin account exists', admin, 'Run "1. Set up database".');
  add('The admin password is set', admin && props.getProperty('PW_HASH_' + admin.admin_id), 'Run "2. Set admin password".');
  var folderOk = true; try { mediaFolder_(); } catch (e) { folderOk = false; }
  add('The Google Drive media folder is ready', folderOk, 'Run "3. Set up media storage".');
  add('Upload addresses are set (UPLOAD_ORIGINS)', CONFIG.UPLOAD_ORIGINS.every(function (o) { return o.indexOf('YOUR-NAME') < 0; }),
    'In Code.gs replace https://YOUR-NAME.github.io with your real GitHub Pages address, then deploy a new version.');
  if (ready) readAll_('Settings').forEach(function (r) { s[r.key] = r.value; });
  add('Contact email is filled in', s.email, 'Admin > Settings > Contact details.');
  add('Phone and address are filled in', s.phone && s.address, 'Admin > Settings > Contact details.');
  add('The company story is written', s.about_text && s.about_text !== 'Write your company story here.', 'Admin > Settings > About.');
  return out;
}

// Makes a dated copy of the spreadsheet in your Google Drive (uploaded photos and videos stay where they are)
function backupDatabase() {
  var ss = ss_(), copy = DriveApp.getFileById(ss.getId()).makeCopy('Backup ' + ss.getName() + ' ' + nowIso_().slice(0, 10));
  return copy.getUrl();
}

function menuCheck() {
  var ui = SpreadsheetApp.getUi();
  try {
    var lines = checkSetup_().map(function (c) { return (c.ok ? '[OK]  ' : '[TO DO]  ') + c.label + (c.ok ? '' : '\n        -> ' + c.fix); });
    ui.alert('Setup check', lines.join('\n'), ui.ButtonSet.OK);
  } catch (e) { ui.alert('Check failed', String(e.message || e), ui.ButtonSet.OK); }
}

function menuBackup() {
  var ui = SpreadsheetApp.getUi();
  try { ui.alert('Backup created', 'A copy of the database was saved in your Google Drive:\n' + backupDatabase(), ui.ButtonSet.OK); }
  catch (e) { ui.alert('Backup failed', String(e.message || e), ui.ButtonSet.OK); }
}

function menuSampleData() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Add sample data?', 'This adds a few test posts, services and gallery items. Run it only once.', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  try { addSampleData(); ui.alert('Sample data added.'); } catch (e) { ui.alert('Failed', String(e.message || e), ui.ButtonSet.OK); }
}

function menuUnlock() { unlockLogin(); SpreadsheetApp.getUi().alert('Admin login is unlocked.'); }
