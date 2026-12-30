/**
 * Máy chủ cho "Đêm Sao Ôn Quản Trị": đăng ký, đăng nhập, hồ sơ, bảng xếp hạng.
 * Dán toàn bộ file này vào Apps Script của một Google Sheet trống (xem HUONG-DAN.md).
 * Đặt mã quản trị ở Project Settings → Script properties → ADMIN_KEY.
 */
var COLS = ['id', 'user', 'email', 'salt', 'hash', 'token', 'profile', 'board', 'state', 'flags', 'banned', 'updated'];
var EMAIL_RE = /^[a-z0-9][a-z0-9._-]*@st\.buh\.edu\.vn$/;
var USER_RE = /^[a-z0-9][a-z0-9._]{2,19}$/;
var PH_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var s = ss.getSheetByName('users');
  if (!s) { s = ss.insertSheet('users'); s.getRange(1, 1, s.getMaxRows(), COLS.length).setNumberFormat('@'); s.appendRow(COLS); }
  return s;
}
function rows_() {
  var v = sheet_().getDataRange().getValues();
  return v.slice(1).map(function (r, i) {
    var o = { _row: i + 2 };
    COLS.forEach(function (c, j) { o[c] = r[j]; });
    return o;
  });
}
function write_(u) {
  u.updated = new Date().getTime();
  var line = COLS.map(function (c) { return u[c] === undefined ? '' : u[c]; });
  var s = sheet_();
  if (u._row) s.getRange(u._row, 1, 1, COLS.length).setValues([line]);
  else s.appendRow(line);
}
function find_(key, val) { return rows_().filter(function (u) { return String(u[key]) === String(val); })[0]; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(e) { return { ok: false, err: e }; }
function parse_(s, d) { try { return JSON.parse(s) || d; } catch (e) { return d; } }
function hex_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function hash_(salt, pw) {
  var h = salt + '|' + pw;
  for (var i = 0; i < 200; i++) h = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8));
  return 'h' + h;
}
function uid_() { return 'u' + Utilities.getUuid().replace(/-/g, ''); }

/* ---------- làm sạch dữ liệu gửi lên ---------- */
function text_(s, max) { return String(s || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max); }
/* Mỗi hình con vật chỉ một người dùng: danh sách hình đã có chủ (người dùng ảnh tự tải không chiếm hình). */
function taken_(exceptId) {
  return rows_().filter(function (u) { return u.id !== exceptId; })
    .map(function (u) { return parse_(u.profile, {}); })
    .filter(function (p) { return !p.ph && p.av >= 0; })
    .map(function (p) { return p.av; });
}
function profile_(p) {
  p = p || {};
  var nm = text_(p.nm, 60), cl = text_(p.cl, 20).toUpperCase(), kh = text_(p.kh, 4).toUpperCase();
  if (nm.split(' ').length < 2 || /\d/.test(nm)) return { err: 'name' };
  if (cl.length < 2) return { err: 'cls' };
  if (!/^K\d{2}$/.test(kh)) return { err: 'kh' };
  var ph = String(p.ph || '');
  ph = ph.length < 9000 && PH_RE.test(ph) ? ph : '';
  var av = parseInt(p.av, 10);
  av = ph || isNaN(av) ? -1 : Math.max(-1, Math.min(49, av));
  return { v: { nm: nm, cl: cl, kh: kh, av: av, ph: ph } };
}
function num_(x, max) { x = Number(x); return isFinite(x) ? Math.max(0, Math.min(max, Math.round(x))) : 0; }
function board_(b) {
  b = b || {};
  var sets = [0, 1, 2, 3, 4].map(function (i) { return num_(b.sets && b.sets[i], 100); });
  var fa = [num_(b.fa && b.fa[0], 500), 0];
  fa[1] = num_(b.fa && b.fa[1], fa[0]);
  return {
    done: num_(b.done, 500), sets: sets, test: sets.reduce(function (a, c) { return a + c; }, 0),
    xp: num_(b.xp, 5000), wxp: num_(b.wxp, 5000), wk: /^\d{4}-\d{1,2}-\d{1,2}$/.test(b.wk) ? b.wk : '',
    bs: num_(b.bs, 3650), days: num_(b.days, 3650), fa: fa
  };
}
function account_(u) {
  var p = parse_(u.profile, {});
  return { ok: true, id: u.id, token: u.token, user: u.user, email: u.email, nm: p.nm, cl: p.cl, kh: p.kh, av: p.av, ph: p.ph, state: u.state || '' };
}
function auth_(o) {
  var u = find_('id', o.id);
  if (!u || u.token !== o.token) return { err: 'auth' };
  if (u.banned) return { err: 'banned' };
  return { u: u };
}

/* ---------- mã xác nhận gửi qua email ---------- */
function sendCode_(o) {
  var email = String(o.email || '').trim().toLowerCase(), purpose = o.purpose === 'reset' ? 'reset' : 'reg';
  if (!EMAIL_RE.test(email)) return fail_('email');
  var u = find_('email', email);
  if (u && u.banned) return fail_('banned');
  if (purpose === 'reg') {
    if (u) return fail_('exists');
    var us = String(o.user || '').toLowerCase();
    if (!USER_RE.test(us)) return fail_('user');
    if (find_('user', us)) return fail_('usertaken');
  } else if (!u) return fail_('noacct');
  var cache = CacheService.getScriptCache();
  if (cache.get('wait:' + email)) return fail_('wait');
  if (MailApp.getRemainingDailyQuota() < 1) return fail_('quota');
  var code = String(Math.floor(100000 + Math.random() * 900000));
  cache.put('code:' + purpose + ':' + email, JSON.stringify({ c: code, n: 0 }), 600);
  cache.put('wait:' + email, '1', 60);
  MailApp.sendEmail(email, 'Mã xác nhận: ' + code, 'Mã của bạn cho Đêm Sao Ôn Quản Trị là ' + code + '. Mã dùng được trong 10 phút.');
  return { ok: true };
}
function checkCode_(purpose, email, code) {
  var cache = CacheService.getScriptCache(), key = 'code:' + purpose + ':' + email;
  var v = parse_(cache.get(key), null);
  if (!v) return 'nocode';
  if (v.n >= 5) return 'toomany';
  if (v.c !== String(code || '').trim()) { v.n++; cache.put(key, JSON.stringify(v), 600); return 'code'; }
  cache.remove(key);
  return '';
}

function handle_(o) {
  var cache = CacheService.getScriptCache(), a, u, p;
  switch (o.action) {
    case 'send_code': return sendCode_(o);
    case 'verify': {
      var email = String(o.email || '').trim().toLowerCase(), us = String(o.user || '').toLowerCase(), pw = String(o.pw || '');
      if (!EMAIL_RE.test(email)) return fail_('email');
      if (!USER_RE.test(us)) return fail_('user');
      if (pw.length < 6 || pw.length > 64) return fail_('pw');
      p = profile_(o);
      if (p.err) return fail_(p.err);
      if (find_('email', email)) return fail_('exists');
      if (find_('user', us)) return fail_('usertaken');
      if (p.v.av >= 0 && taken_('').indexOf(p.v.av) >= 0) return fail_('avtaken');
      var ce = checkCode_('reg', email, o.code);
      if (ce) return fail_(ce);
      var salt = 's' + Utilities.getUuid();
      u = { id: uid_(), user: us, email: email, salt: salt, hash: hash_(salt, pw), token: uid_(), profile: JSON.stringify(p.v), board: JSON.stringify(board_()), state: '', flags: '', banned: '' };
      write_(u);
      return account_(u);
    }
    case 'login': {
      var name = String(o.user || '').toLowerCase(), key = 'fail:' + name, n = Number(cache.get(key) || 0);
      if (n >= 5) return fail_('locked');
      u = find_('user', name);
      if (!u || u.hash !== hash_(u.salt, String(o.pw || ''))) { cache.put(key, String(n + 1), 600); return fail_('login'); }
      if (u.banned) return fail_('banned');
      cache.remove(key);
      return account_(u);
    }
    case 'reset': {
      var em = String(o.email || '').trim().toLowerCase(), np = String(o.pw || '');
      if (np.length < 6 || np.length > 64) return fail_('pw');
      u = find_('email', em);
      if (!u) return fail_('noacct');
      if (u.banned) return fail_('banned');
      var re = checkCode_('reset', em, o.code);
      if (re) return fail_(re);
      u.salt = 's' + Utilities.getUuid(); u.hash = hash_(u.salt, np); u.token = uid_();
      write_(u);
      return account_(u);
    }
    case 'pull': a = auth_(o); return a.err ? fail_(a.err) : account_(a.u);
    case 'sync': {
      a = auth_(o);
      if (a.err) return fail_(a.err);
      u = a.u;
      p = profile_(o.profile);
      var clash = null;
      if (!p.err) {
        var old = parse_(u.profile, {});
        if (p.v.av >= 0 && (old.ph || old.av !== p.v.av) && taken_(u.id).indexOf(p.v.av) >= 0) {
          p.v.av = old.av; p.v.ph = old.ph; clash = old;
        }
        u.profile = JSON.stringify(p.v);
      }
      u.board = JSON.stringify(board_(o.board));
      var st = String(o.state || '');
      if (st.charAt(0) === '{' && st.length < 49000) u.state = st;
      u.flags = JSON.stringify({ fast: num_(o.flags && o.flags.fast, 9999) });
      write_(u);
      return clash ? { ok: true, avtaken: true, av: clash.av, ph: clash.ph } : { ok: true };
    }
    case 'leave': a = auth_(o); if (a.err) return fail_(a.err); sheet_().deleteRow(a.u._row); return { ok: true };
    case 'admin_list':
    case 'admin_ban': {
      var admin = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
      var tries = Number(cache.get('fail:admin') || 0);
      if (tries >= 10) return fail_('locked');
      if (!admin || o.key !== admin) { cache.put('fail:admin', String(tries + 1), 600); return fail_('auth'); }
      if (o.action === 'admin_ban') {
        u = find_('id', o.id);
        if (!u) return fail_('noacct');
        u.banned = o.ban ? 1 : '';
        write_(u);
        return { ok: true };
      }
      return { ok: true, users: rows_().map(function (x) { return { id: x.id, email: x.email, nm: parse_(x.profile, {}).nm, banned: !!x.banned, fl: parse_(x.flags, {}) }; }) };
    }
  }
  return fail_('server');
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    return json_(handle_(JSON.parse(e.postData.contents)));
  } catch (x) {
    return json_(fail_('busy'));
  } finally {
    lock.releaseLock();
  }
}

/* Bảng xếp hạng công khai: chỉ trả họ tên, lớp, khóa, ảnh và điểm, không có email hay mật khẩu. */
function doGet() {
  var rows = rows_().filter(function (u) { return !u.banned; }).map(function (u) {
    var r = parse_(u.board, board_()), p = parse_(u.profile, {});
    r.id = u.id; r.nm = p.nm; r.cl = p.cl; r.kh = p.kh; r.av = p.av; r.ph = p.ph;
    return r;
  });
  return json_({ ok: true, rows: rows, taken: taken_('') });
}
