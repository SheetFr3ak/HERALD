/**
 * ============================================================================
 *  📯 HERALD: Hub for Event Reminders, Alliance Legions & Duties 📯
 *  (formerly W.A.T.C.H.; the short name is HERALD)
 *  Code.gs  ·  v.1.1.0 "Lookout"
 *  Made By Project Sheet/Fr3aks, KS ID Number: 58403730
 * ============================================================================
 *  WHAT THIS FILE IS
 *    The server side of the portal (Google Apps Script, bound to the Sheet).
 *    It owns the schedule (events), the roster, the KvK-prep availability and
 *    the sign-in. It does NOT send reminders or book slots: the Discord bot
 *    does that later (Phases 2-3) by reading the read-only feed this file
 *    publishes.
 *
 *  WHAT IS NEW IN v.1.1.0
 *    - EVENT CATALOG: every kingdom gets the full list of Kingshot events, but
 *      only the ones a leader switches ON can be used (young servers do not have
 *      Flamedragon Tyrant yet). Each type carries an editable hint and an
 *      approximate "unlock day". These are guides, never rules.
 *    - SERVER START DATE per kingdom (typed by a leader) so the panel can show
 *      "server day N" next to each event type's unlock day.
 *    - REPEATS: a leader can create "every N days, X times" in one go. They are
 *      ordinary events that share a series id, so each one can still be changed
 *      or cancelled alone (alliances move dates all the time).
 *    - LABEL on an event (e.g. "Trap 3 (shell)") to tell apart Bear Hunt traps.
 *
 *  WHAT WAS NEW IN v.1.0.0
 *    - Everything hangs off a KINGDOM, so other kingdoms can be added later.
 *    - Events are entered by hand by leaders in the web "Leader Panel", so the
 *      Sheet itself never has to be shared with anyone.
 *    - Two kinds of event ("mode"):
 *        Group        -> reminders go to a kingdom / alliance / legion roster
 *        Appointment  -> KvK prep: players give availability, a leader assigns
 *                        each player one slot, reminders follow that slot
 *    - Alliance tags and event types are DATA (tabs), not code, so a kingdom
 *      can rename or add them without anyone editing this file.
 *    - A read-only JSON feed (?feed=1) for the bot. It never contains Discord
 *      IDs, emails or codes.
 *
 *  WHY IT IS BUILT THIS WAY (the short version; the long version is ReadMe.md)
 *    - All times are stored in UTC and only converted for display in the
 *      browser. Daylight saving can never corrupt data.
 *    - A KvK slot is stored as "minutes after that day's 00:00 UTC" (an
 *      offset; the first edge slot is -15). Tiny numbers, easy to validate.
 *    - Secrets (code hashes, emails, the pepper, the feed key) live in Script
 *      Properties, NOT in the Sheet.
 *    - Every call from the page goes through run_(), which adds rate limiting,
 *      a lock for writers and a circuit breaker.
 *    - Leader rights are checked on the SERVER for every leader call. Hiding a
 *      button in the page is never the protection.
 *
 *  FIRST-TIME SETUP: see ReadMe.md. In short: paste this file and Index.html,
 *  run setupHerald once (it also names the Sheet), make the owner account from the Sheet menu, then
 *  Deploy > New deployment > Web app > Execute as: Me > Access: Anyone.
 * ============================================================================
 */

var VERSION = 'v.1.1.0';
var RELEASE = 'Lookout';

/* ----------------------------------------------------------------------------
 * CONFIG — every tunable number lives here so nothing is a mystery elsewhere.
 * -------------------------------------------------------------------------- */
var CFG = {
  PREP_HOURS: 130,                // KvK prep: Monday 00:00 -> Saturday 10:00 UTC = 5 days + 10 hours

  // Sign-in protection
  HASH_ROUNDS: 120,               // repeated hashing slows guessing down
  MAX_FAILS: 5,                   // wrong codes before a lockout
  LOCK_SEC: 15 * 60,              // lockout length
  SESSION_SEC: 6 * 60 * 60,       // 6 hours (CacheService hard maximum is 6h)
  CODE_MIN: 6, CODE_MAX: 32,      // edit code length

  // Email (optional, used only for verify + reset codes)
  MAIL: {
    COOLDOWN_SEC: 10 * 60,        // one email per player per 10 minutes
    PER_DAY: 3,                   // max emails per KS ID per day
    PER_HOUR_DEVICE: 5,           // max emails per browser per hour
    RESERVE: 20,                  // never use the last 20 of Google's daily quota
    OTP_TTL_SEC: 10 * 60,         // a code works for 10 minutes
    OTP_TRIES: 5                  // wrong guesses allowed per code
  },

  // Request protection
  RATE_PER_MIN: 90,               // calls per browser per minute (leader panel is chattier)
  LOCK_WAIT_MS: 4000,             // how long a writer waits for the Sheet lock
  LOCK_RETRIES: 3,                // tries (with growing pauses) before giving up
  BREAKER_FAILS: 15,              // lock failures inside 60s that "trip" the breaker
  BREAKER_PAUSE_SEC: 20           // how long the breaker stays open
};

var DAY_TITLES = {
  1: 'Chief Minister (Construction)',
  2: 'Chief Minister (Research)',
  3: 'No Title',
  4: 'Noble Advisor (Troop Training)',
  5: 'Chief Minister or Noble Advisor'
};

/* ----------------------------------------------------------------------------
 * ENTRY POINTS
 * -------------------------------------------------------------------------- */

/** Serves the page, or the bot feed when the link ends in ?feed=1. */
function doGet(e) {
  if (e && e.parameter && e.parameter.feed) return feed_(e);
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('📯 HERALD')   // short form for the browser tab
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Adds the owner menu to the Sheet. Players and leaders never see it. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Portal Settings')
    .addItem('1. First-time setup (run once)', 'setupHerald')
    .addItem('Name this Sheet “HERALD”', 'applyHeraldName')
    .addItem('2. Create the owner account…', 'menuCreateOwner')
    .addSeparator()
    .addItem('Add a kingdom…', 'menuAddKingdom')
    .addItem('Add a leader…', 'menuAddLeader')
    .addItem('Remove a leader…', 'menuRemoveLeader')
    .addItem("Reset a player's edit code…", 'menuResetCode')
    .addSeparator()
    .addItem('Bot feed link & key…', 'menuFeed')
    .addItem('Rebuild Coverage tab', 'menuRebuildCoverage')
    .addItem('Protection status & email quota', 'menuStatus')
    .addToUi();
}

/* ----------------------------------------------------------------------------
 * SMALL UTILITIES
 * -------------------------------------------------------------------------- */
function props_() { return PropertiesService.getScriptProperties(); }
function cache_() { return CacheService.getScriptCache(); }

/** Throws an error the player is allowed to read (everything else becomes a generic message). */
function fail_(msg, code) { var e = new Error(msg); e.user = true; e.code = code || ''; throw e; }

function toHex_(bytes) {
  return bytes.map(function (b) { b = b < 0 ? b + 256 : b; return ('0' + b.toString(16)).slice(-2); }).join('');
}
function sha256_(text) {
  return toHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8));
}
/** Compares two strings in the same time no matter where they differ (no timing leaks). */
function safeEq_(a, b) {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  var d = 0;
  for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** Random strings from UUIDs. Math.random() is predictable, so it is never used for secrets. */
function randHex_(n) {
  var s = '';
  while (s.length < n) s += Utilities.getUuid().replace(/-/g, '');
  return s.slice(0, n);
}
function randDigits_(n) {
  var s = '';
  while (s.length < n) s += String(parseInt(randHex_(8), 16) % 1000000 + 1000000).slice(1);
  return s.slice(0, n);
}
function ymd_(ms) {
  var d = new Date(ms);
  function p(n) { return ('0' + n).slice(-2); }
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}
function parseYmd_(s) {
  var a = String(s).split('-');
  return Date.UTC(+a[0], +a[1] - 1, +a[2]);
}
function validId_(id) { return /^\d{4,12}$/.test(String(id)); }

/** The pepper is a server-only secret mixed into every hash. Created once, never shown. */
function pepper_() {
  var p = props_(), v = p.getProperty('PEPPER');
  if (!v) { v = randHex_(64); p.setProperty('PEPPER', v); }
  return v;
}
/** Salted + peppered SHA-256, repeated HASH_ROUNDS times. */
function hashCode_(code, salt) {
  var pep = pepper_();
  var h = salt + '|' + code + '|' + pep;
  for (var i = 0; i < CFG.HASH_ROUNDS; i++) h = sha256_(h + '|' + salt + '|' + pep);
  return h;
}

/* ----------------------------------------------------------------------------
 * REQUEST PROTECTION (guard) — every public api_* function runs through run_()
 * -------------------------------------------------------------------------- */

/** Simple per-browser rate limit stored in the cache (resets every minute). */
function rateLimit_(device) {
  var key = 'RL_' + String(device || 'x').slice(0, 40) + '_' + Math.floor(Date.now() / 60000);
  var c = cache_(), n = Number(c.get(key) || 0) + 1;
  c.put(key, String(n), 90);
  if (n > CFG.RATE_PER_MIN) fail_('Too many requests. Wait a minute and try again.', 'RATE');
}

/** Runs fn while holding the Sheet lock, with retries and a circuit breaker. */
function withLock_(fn) {
  var c = cache_();
  if (c.get('BRK_OPEN')) fail_('The portal is busy right now. Try again in a few seconds.', 'BUSY');
  var lock = LockService.getScriptLock();
  for (var i = 1; i <= CFG.LOCK_RETRIES; i++) {
    if (lock.tryLock(CFG.LOCK_WAIT_MS)) {
      try { return fn(); } finally { lock.releaseLock(); }
    }
    Utilities.sleep(150 * i + parseInt(randHex_(2), 16));   // growing, slightly random pause
  }
  // Could not get the lock: count it; too many in a minute trips the breaker.
  var n = Number(c.get('BRK_N') || 0) + 1;
  c.put('BRK_N', String(n), 60);
  if (n >= CFG.BREAKER_FAILS) c.put('BRK_OPEN', '1', CFG.BREAKER_PAUSE_SEC);
  fail_('The portal is busy right now. Try again in a few seconds.', 'BUSY');
}

/**
 * Wrapper for every api_*. Always returns a plain object { ok, ... } so the
 * page never has to guess. Unexpected errors are logged, not shown.
 */
function run_(device, writes, fn) {
  try {
    rateLimit_(device);
    return writes ? withLock_(fn) : fn();
  } catch (e) {
    if (e && e.user) return { ok: false, error: e.message, code: e.code || '' };
    try { log_('ERROR', '', String(e && e.message).slice(0, 200)); } catch (x) {}
    return { ok: false, error: 'Something went wrong. Please try again in a moment.' };
  }
}


/* ----------------------------------------------------------------------------
 * SHEET LAYOUT — one place that says what every tab holds.
 * "text" lists columns forced to plain text so Sheets never turns a KS ID,
 * kingdom number, date or time into a number or a date by itself.
 * -------------------------------------------------------------------------- */
var T = {
  KINGDOMS: { name: 'Kingdoms',     h: ['Kingdom', 'Name', 'Active', 'Discord server ID', 'Default channel ID', 'Server start (UTC date)'], text: [1, 4, 5, 6] },
  ALLIANCES:{ name: 'Alliances',    h: ['Kingdom', 'Tag', 'Aliases', 'Active'], text: [1] },
  TYPES:    { name: 'EventTypes',   h: ['Kingdom', 'Event type', 'Mode', 'Active', 'Unlock hint', 'Unlock day (approx.)'], text: [1] },
  EVENTS:   { name: 'Events',       h: ['Event ID', 'Kingdom', 'Type', 'Mode', 'Audience', 'Alliance', 'Legion', 'Start (UTC)', 'End (UTC)', 'Status', 'Note', 'Updated (UTC)', 'Label', 'Series ID'], text: [1, 2, 7, 8, 9, 12, 13, 14] },
  ROSTER:   { name: 'Roster',       h: ['KS ID', 'Kingdom', 'Alliance', 'Legion', 'Role', 'Delivery channel', 'Updated (UTC)'], text: [1, 2, 4, 7] },
  PLAYERS:  { name: 'Players',      h: ['KS ID', 'Name', 'Kingdom', 'Time zone', 'Created (UTC)', 'Last sign-in (UTC)', 'Reset email'], text: [1, 3, 5, 6] },
  ADMINS:   { name: 'Admins',       h: ['KS ID', 'Kingdom (or *)', 'Note'], text: [1, 2] },
  // Availability: slots are minutes after that day's 00:00 UTC (first edge slot = -15).
  AVAIL:    { name: 'Availability', h: ['KS ID', 'Kingdom', 'Event ID', 'Day', 'Slot offsets', 'Times (UTC)', 'Assigned offset', 'Updated (UTC)'], text: [1, 2, 3, 5, 6, 8] },
  COVER:    { name: 'Coverage',     h: ['Kingdom', 'Event ID', 'Day', 'Slot start (UTC)', 'Players', 'KS IDs'], text: [1, 2, 4] },
  ACT:      { name: 'Activity',     h: ['Time (UTC)', 'KS ID', 'Action', 'Detail'], text: [] }
};

/* WHY: when a new version adds a column to a tab that already exists in your
 * Sheet, the header is added to the right of the old ones (old columns never
 * move, so no data is touched). Checked once per run, per tab. */
var HDR_OK_ = {};
function sh_(key) {
  var t = T[key], ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(t.name);
  if (sh && !HDR_OK_[key]) {
    HDR_OK_[key] = true;
    var have = sh.getLastColumn();
    if (have > 0 && have < t.h.length) {
      if (sh.getMaxColumns() < t.h.length) sh.insertColumnsAfter(sh.getMaxColumns(), t.h.length - sh.getMaxColumns());
      sh.getRange(1, have + 1, 1, t.h.length - have).setValues([t.h.slice(have)]).setFontWeight('bold');
      t.text.forEach(function (col) { if (col > have) sh.getRange(1, col, sh.getMaxRows(), 1).setNumberFormat('@'); });
    }
  }
  if (!sh) {
    HDR_OK_[key] = true;
    sh = ss.insertSheet(t.name);
    sh.getRange(1, 1, 1, t.h.length).setValues([t.h]).setFontWeight('bold');
    sh.setFrozenRows(1);
    t.text.forEach(function (c) { sh.getRange(1, c, sh.getMaxRows(), 1).setNumberFormat('@'); });
  }
  return sh;
}
/** Every data row of a tab as an array; each array also carries ._row (its Sheet row number). */
function rows_(key) {
  var t = T[key], sh = sh_(key), last = sh.getLastRow();
  if (last < 2) return [];
  var v = sh.getRange(2, 1, last - 1, t.h.length).getValues();
  for (var i = 0; i < v.length; i++) v[i]._row = i + 2;
  return v;
}
function put_(key, row, vals) { sh_(key).getRange(row, 1, 1, vals.length).setValues([vals]); }
function add_(key, vals) { sh_(key).appendRow(vals); }
function delRows_(key, rowNums) {
  var sh = sh_(key);
  rowNums.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });   // bottom-up keeps numbers valid
}
function nowIso_() { return new Date().toISOString(); }
function isoOf_(ms) { return new Date(ms).toISOString().slice(0, 19) + 'Z'; }
function yes_(v) { return String(v).toLowerCase() !== 'no' && String(v).toLowerCase() !== 'false'; }

/** Appends to the Activity tab and trims it so it can never grow forever. */
function log_(action, id, detail) {
  var sh = sh_('ACT');
  sh.appendRow([nowIso_(), String(id || ''), action, detail || '']);
  if (sh.getLastRow() > 5000) sh.deleteRows(2, 1000);
}
/** Row number of the first row whose first column equals id (or -1). */
function findRow_(key, id) {
  var r = rows_(key);
  for (var i = 0; i < r.length; i++) if (String(r[i][0]) === String(id)) return r[i]._row;
  return -1;
}
/** Bumped on every change that the bot cares about, so it can skip unchanged polls. */
function bumpVer_() {
  var p = props_();
  p.setProperty('DATA_VER', String(Number(p.getProperty('DATA_VER') || 0) + 1));
}

/* ----------------------------------------------------------------------------
 * KINGDOMS, ALLIANCES, EVENT TYPES
 * -------------------------------------------------------------------------- */
/** "Server day 1" is the day the kingdom opened. Returns 0 when no start date is set. */
function serverDay_(start, now) {
  var ms = Date.parse(String(start || '') + 'T00:00:00Z');
  return isFinite(ms) && ms <= now ? Math.floor((now - ms) / 864e5) + 1 : 0;
}
function kingdomRow_(kd) {
  var r = rows_('KINGDOMS');
  for (var i = 0; i < r.length; i++) if (String(r[i][0]) === String(kd)) return r[i];
  return null;
}
function kingdomOk_(kd) { var r = kingdomRow_(kd); return !!r && yes_(r[2]); }

function cleanTag_(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
function allianceList_(kd, activeOnly) {
  return rows_('ALLIANCES').filter(function (r) { return String(r[0]) === String(kd) && (!activeOnly || yes_(r[3])); })
    .map(function (r) {
      return { tag: String(r[1]), aliases: String(r[2] || '').split(',').map(cleanTag_).filter(Boolean), active: yes_(r[3]), _row: r._row };
    });
}
/** Turns a tag OR an old alias into the current tag. Returns '' when nothing matches. */
function resolveAlliance_(kd, text) {
  var t = cleanTag_(text); if (!t) return '';
  var list = allianceList_(kd, true);
  for (var i = 0; i < list.length; i++) if (list[i].tag === t || list[i].aliases.indexOf(t) > -1) return list[i].tag;
  return '';
}
function typesList_(kd, activeOnly) {
  return rows_('TYPES').filter(function (r) { return String(r[0]) === String(kd) && (!activeOnly || yes_(r[3])); })
    .map(function (r) {
      var d = parseInt(r[5], 10);
      return { name: String(r[1]), mode: String(r[2]), active: yes_(r[3]), hint: String(r[4] || ''), unlockDay: isFinite(d) ? d : 0, _row: r._row };
    });
}
function typeOf_(kd, name) {
  var l = typesList_(kd, false);
  for (var i = 0; i < l.length; i++) if (l[i].name === String(name)) return l[i];
  return null;
}
/* THE EVENT CATALOG
 * [name, mode, approximate server day it unlocks (0 = unknown), hint, on by default]
 * These are GUIDES copied from player-community sources and the game calendar,
 * NOT verified rules and not the same for every kingdom (some events roll out
 * to groups of kingdoms). Leaders can edit the hint and the day in the panel, so
 * a wrong number here is a one-minute fix, not a code change. */
var CATALOG = [
  ['KvK Prep',              'Appointment', 70,  'Every 4 weeks. Opens around server day 70 (Age of Truegold). Players give availability and a leader assigns slots.', true],
  ['Swordland Summit League','Group',      280, 'About every 6 weeks. Opens around server day 280 (Generation 5 heroes).', false],
  ['Swordland Showdown',    'Group',       0,   'The smaller Swordland event.', false],
  ['Tri-Alliance Clash',    'Group',       0,   '', false],
  ['Bear Hunt',             'Group',       2,   'From server day 2, about every other day. Use the label for each trap, e.g. Trap 1, Trap 2, Trap 3 (shell).', false],
  ['Sanctuary Battles',     'Group',       4,   'Registration from around day 4, first battle around day 7.', false],
  ['Castle Battle',         'Group',       54,  'Saturdays 12:00-17:00 UTC. First one around day 54.', false],
  ['Alliance Brawl',        'Group',       0,   'Starts 2 days after the KvK battle, for kingdoms that took part.', false],
  ['Viking Vengeance',      'Group',       170, 'Higher difficulties (12-20) unlock around day 170.', false],
  ['Kingdom Transfer',      'Group',       150, 'Opens on announced Sundays for a week. Needs Truegold 5 (around day 150).', false],
  ['Flamedragon Tyrant',    'Group',       315, 'Older kingdoms only: around day 315-360 (Generation 6 heroes). Released to groups of kingdoms in seasons.', false],
  ['Strongest Governor',    'Group',       0,   '', false],
  ['Hero Rally',            'Group',       0,   '', false]
];
/* Names used by v.1.0.x, renamed to the in-game names. Events follow the rename. */
var TYPE_RENAMES = [['Sword Land Summit', 'Swordland Summit League'], ['Land', 'Swordland Showdown'], ['Tri-Alliance', 'Tri-Alliance Clash']];

/** Brings one kingdom's EventTypes up to date. Safe to run again and again:
 *  it renames old names, adds missing types (switched OFF unless listed in onNames
 *  or on by default), and fills blank hints. It never switches anything on or off
 *  that already exists, and never overwrites a hint a leader typed. */
function syncCatalog_(kd, onNames) {
  kd = String(kd); onNames = onNames || [];
  TYPE_RENAMES.forEach(function (p) {
    var cur = typeOf_(kd, p[0]);
    if (cur && !typeOf_(kd, p[1])) {
      rows_('EVENTS').forEach(function (r) { if (String(r[1]) === kd && String(r[2]) === cur.name) sh_('EVENTS').getRange(r._row, 3).setValue(p[1]); });
      put_('TYPES', cur._row, [kd, p[1], cur.mode, cur.active ? 'Yes' : 'No', cur.hint, cur.unlockDay || '']);
    }
  });
  CATALOG.forEach(function (c) {
    var cur = typeOf_(kd, c[0]);
    if (!cur) add_('TYPES', [kd, c[0], c[1], (c[4] || onNames.indexOf(c[0]) > -1) ? 'Yes' : 'No', c[3], c[2] || '']);
    else if ((!cur.hint && c[3]) || (!cur.unlockDay && c[2])) put_('TYPES', cur._row, [kd, cur.name, cur.mode, cur.active ? 'Yes' : 'No', cur.hint || c[3], cur.unlockDay || c[2] || '']);
  });
}
function seedKingdom_(kd, name, tags, onNames) {
  if (kingdomRow_(kd)) return false;
  add_('KINGDOMS', [String(kd), name || ('Kingdom ' + kd), 'Yes', '', '', '']);
  syncCatalog_(kd, onNames);
  (tags || []).forEach(function (tg) { add_('ALLIANCES', [String(kd), tg, '', 'Yes']); });
  bumpVer_();
  return true;
}

/* ----------------------------------------------------------------------------
 * EVENTS
 * -------------------------------------------------------------------------- */
function evObj_(r) {
  return { id: String(r[0]), kingdom: String(r[1]), type: String(r[2]), mode: String(r[3]), audience: String(r[4]),
    alliance: String(r[5] || ''), legion: String(r[6] || ''), start: Date.parse(r[7]), end: Date.parse(r[8]),
    status: String(r[9] || 'Active'), note: String(r[10] || ''), label: String(r[12] || ''), series: String(r[13] || ''), _row: r._row };
}
function eventsOf_(kd) {
  return rows_('EVENTS').filter(function (r) { return String(r[1]) === String(kd); }).map(evObj_)
    .sort(function (a, b) { return a.start - b.start; });
}
function eventById_(id) {
  var r = rows_('EVENTS');
  for (var i = 0; i < r.length; i++) if (String(r[i][0]) === String(id)) return evObj_(r[i]);
  return null;
}
function evState_(e, now) { return now < e.start ? 'upcoming' : (now <= e.end ? 'live' : 'ended'); }
function nextEventId_() {
  var p = props_(), n = Number(p.getProperty('EVSEQ') || 0) + 1;
  p.setProperty('EVSEQ', String(n));
  return 'E' + ('0000' + n).slice(-5);
}
function nextSeriesId_() {
  var p = props_(), n = Number(p.getProperty('SERSEQ') || 0) + 1;
  p.setProperty('SERSEQ', String(n));
  return 'S' + ('0000' + n).slice(-5);
}
/** KvK-prep style events in the shape the page's availability view uses. */
function apptList_(kd, now) {
  return eventsOf_(kd).filter(function (e) { return e.mode === 'Appointment' && e.status !== 'Cancelled' && e.end >= now - 14 * 864e5; })
    .map(function (e) { return { id: e.id, name: e.type, start: e.start, prepEnd: e.end, state: evState_(e, now), locked: e.status === 'Locked', note: e.note }; });
}
/** Does this event concern this roster row? (Kingdom-wide events concern everyone.) */
function eventMine_(e, ro) {
  if (e.audience === 'Kingdom') return true;
  if (!ro || !ro.alliance) return false;
  if (e.audience === 'Alliance') return e.alliance === ro.alliance;
  return e.alliance === ro.alliance && e.legion === ro.legion;
}

/* ----------------------------------------------------------------------------
 * SLOTS (KvK prep)
 * -------------------------------------------------------------------------- */
/** Valid slot offsets for a day: 49 for days 1-4, 69 for day 5 (runs to Saturday 10:00 UTC). */
function offsetsFor_(day) {
  var a = [-15], max = day === 5 ? 2025 : 1425;
  for (var o = 15; o <= max; o += 30) a.push(o);
  return a;
}
function fmtOff_(o) {
  if (o === -15) return '23:45(prev)';
  var m = ((o % 1440) + 1440) % 1440;
  return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2);
}
function parseOffs_(cell) {
  return String(cell === null || cell === undefined ? '' : cell).split(',')
    .filter(function (x) { return x !== ''; }).map(Number).filter(function (n) { return !isNaN(n); });
}
function hasVal_(v) { return v !== '' && v !== null && v !== undefined; }

/* ----------------------------------------------------------------------------
 * SESSIONS, PROFILES, LEADER RIGHTS
 * -------------------------------------------------------------------------- */
function newSession_(id) {
  var token = randHex_(48);
  cache_().put('S_' + token, String(id), CFG.SESSION_SEC);
  return token;
}
function requireSession_(token) {
  var id = token ? cache_().get('S_' + token) : null;
  if (!id) fail_('Your session ended. Please sign in again.', 'AUTH');
  return id;
}
function emailInfo_(id) {
  var raw = props_().getProperty('EM_' + id);
  if (!raw) return { masked: '', verified: false };
  var o = JSON.parse(raw), at = o.email.indexOf('@');
  return { masked: o.email.charAt(0) + '•••••' + o.email.slice(at), verified: !!o.verified };
}
function validTz_(tz) {
  try { Utilities.formatDate(new Date(), String(tz), 'HH'); return true; } catch (e) { return false; }
}
function rosterRow_(id) {
  var r = rows_('ROSTER');
  for (var i = 0; i < r.length; i++) if (String(r[i][0]) === String(id)) return r[i];
  return null;
}
/** What an admin may touch: { all: true } for the owner, or { kds: ['321', ...] }. */
function scopeOf_(id) {
  var s = { all: false, kds: [] };
  rows_('ADMINS').forEach(function (r) {
    if (String(r[0]) !== String(id)) return;
    if (String(r[1]).trim() === '*') s.all = true; else s.kds.push(String(r[1]).trim());
  });
  return s;
}
function isLeader_(s) { return s.all || s.kds.length > 0; }
/** Server-side gate for EVERY leader call. */
function requireLeader_(token, kd) {
  var id = requireSession_(token), s = scopeOf_(id);
  kd = String(kd || '');
  if (!kd || !kingdomRow_(kd)) fail_('Pick a kingdom.');
  if (!s.all && s.kds.indexOf(kd) < 0) fail_('You are not a leader of that kingdom.', 'DENIED');
  return id;
}
function profileOf_(id) {
  var pr = rows_('PLAYERS').filter(function (r) { return String(r[0]) === String(id); })[0];
  if (!pr) fail_('Player not found.', 'AUTH');
  var ro = rosterRow_(id), em = emailInfo_(id), sc = scopeOf_(id);
  return {
    ksid: String(pr[0]), name: pr[1], kingdom: String(pr[2]), tz: pr[3],
    alliance: ro ? String(ro[2]) : '', legion: ro ? String(ro[3]) : '', role: ro ? String(ro[4]) : 'Pending',
    email: em.masked, emailVerified: em.verified,
    leader: sc.all ? ['*'] : sc.kds
  };
}
/** Everything a player owns, removed. Used by "delete my data" and by leaders. */
function purgePlayer_(id) {
  ['PLAYERS', 'ROSTER', 'AVAIL'].forEach(function (k) {
    var rs = rows_(k).filter(function (r) { return String(r[0]) === String(id); }).map(function (r) { return r._row; });
    if (rs.length) delRows_(k, rs);
  });
  var p = props_();
  ['PW_', 'EM_', 'MD_'].forEach(function (x) { p.deleteProperty(x + id); });
  cache_().remove('LOCK_' + id); cache_().remove('FAIL_' + id);
}

/* ============================================================================
 * PUBLIC API — PLAYERS (called from Index.html via google.script.run)
 * Names that end in "_" are private in Apps Script, so these do not.
 * ========================================================================== */

/** Page start-up: version plus the public list of kingdoms and their alliance tags. */
function api_init(device) {
  return run_(device, false, function () {
    var ks = rows_('KINGDOMS').filter(function (r) { return yes_(r[2]); }).map(function (r) {
      return { id: String(r[0]), name: String(r[1]), alliances: allianceList_(r[0], true).map(function (a) { return a.tag; }) };
    });
    return { ok: true, version: VERSION, release: RELEASE, now: Date.now(), kingdoms: ks, titles: DAY_TITLES };
  });
}

/**
 * The events a player (or a visitor) can see for one kingdom.
 * Visitors get the whole kingdom schedule; signed-in players also get "mine" flags.
 */
function api_events(device, token, kingdom) {
  return run_(device, false, function () {
    var now = Date.now(), id = token ? cache_().get('S_' + token) : null, kd = String(kingdom || ''), ro = null;
    if (id) { var pr = profileOf_(id); kd = pr.kingdom; ro = { alliance: pr.alliance, legion: pr.legion }; }
    if (!kingdomOk_(kd)) fail_('Pick a kingdom.');
    var evs = eventsOf_(kd).filter(function (e) { return e.status !== 'Cancelled' && e.end >= now - 2 * 864e5; })
      .map(function (e) {
        return { id: e.id, type: e.type, mode: e.mode, audience: e.audience, alliance: e.alliance, legion: e.legion,
          start: e.start, end: e.end, status: e.status, note: e.note, label: e.label, series: e.series, mine: id ? eventMine_(e, ro) : false };
      });
    return { ok: true, kingdom: kd, signedIn: !!id, events: evs, cycles: apptList_(kd, now) };
  });
}

/** Create a new player. p = {ksid,name,kingdom,alliance,tz,code} */
function api_register(device, p) {
  return run_(device, true, function () {
    p = p || {};
    var id = String(p.ksid || '').trim();
    if (!validId_(id)) fail_('KS ID must be 4–12 digits.');
    var name = String(p.name || '').trim().slice(0, 24);
    if (!name) fail_('Please enter your in-game name.');
    var kd = String(parseInt(p.kingdom, 10));
    if (!kingdomOk_(kd)) fail_('That kingdom is not set up in HERALD yet. Ask your leader.');
    var al = '';
    if (p.alliance) { al = resolveAlliance_(kd, p.alliance); if (!al) fail_('Pick your alliance from the list, or leave it blank.'); }
    var code = String(p.code || '');
    if (code.length < CFG.CODE_MIN || code.length > CFG.CODE_MAX) fail_('Edit code must be ' + CFG.CODE_MIN + '–' + CFG.CODE_MAX + ' characters.');
    var tz = validTz_(p.tz) ? p.tz : 'UTC';
    if (props_().getProperty('PW_' + id)) fail_('That KS ID is already registered. Use Sign in (or Forgot code).');
    var salt = randHex_(24), now = nowIso_();
    props_().setProperty('PW_' + id, salt + ':' + hashCode_(code, salt));
    add_('PLAYERS', [id, name, kd, tz, now, now, 'No']);
    // The roster row starts as "Pending": a leader sets legion and starter/sub.
    add_('ROSTER', [id, kd, al, '', 'Pending', 'Discord', now]);
    log_('REGISTER', id, 'kingdom ' + kd);
    return { ok: true, token: newSession_(id), profile: profileOf_(id), cycles: apptList_(kd, Date.now()) };
  });
}

/** Sign in with KS ID + edit code. 5 wrong tries lock that ID for 15 minutes. */
function api_login(device, ksid, code) {
  return run_(device, false, function () {
    var id = String(ksid || '').trim(), c = cache_();
    if (!validId_(id)) fail_('Enter your KS ID (digits only).');
    if (c.get('LOCK_' + id)) fail_('Too many wrong codes. Try again in 15 minutes, or use Forgot code.', 'LOCKED');
    var stored = props_().getProperty('PW_' + id);
    if (!stored) fail_('No player with that KS ID. Choose "New player" first.');
    var parts = stored.split(':');
    var ok = safeEq_(hashCode_(String(code || ''), parts[0]), parts[1]);
    if (!ok) {
      var n = Number(c.get('FAIL_' + id) || 0) + 1;
      c.put('FAIL_' + id, String(n), CFG.LOCK_SEC);
      if (n >= CFG.MAX_FAILS) { c.put('LOCK_' + id, '1', CFG.LOCK_SEC); c.remove('FAIL_' + id); }
      fail_(n >= CFG.MAX_FAILS ? 'Too many wrong codes. Locked for 15 minutes.' : 'Wrong edit code (' + (CFG.MAX_FAILS - n) + ' tries left).');
    }
    c.remove('FAIL_' + id);
    var r = findRow_('PLAYERS', id);
    if (r > 0) sh_('PLAYERS').getRange(r, 6).setValue(nowIso_());
    var prof = profileOf_(id);
    return { ok: true, token: newSession_(id), profile: prof, cycles: apptList_(prof.kingdom, Date.now()) };
  });
}

function api_logout(device, token) {
  return run_(device, false, function () { if (token) cache_().remove('S_' + token); return { ok: true }; });
}

/** Player deletes everything stored about them (needs the edit code). */
function api_deleteMe(device, token, code) {
  return run_(device, true, function () {
    var id = requireSession_(token), stored = (props_().getProperty('PW_' + id) || '').split(':');
    if (!safeEq_(hashCode_(String(code || ''), stored[0]), stored[1] || '')) fail_('Edit code is wrong.');
    var s = scopeOf_(id);
    if (isLeader_(s)) fail_('Leaders cannot delete themselves here. Ask the owner to remove your leader rights first.');
    purgePlayer_(id); cache_().remove('S_' + token);
    log_('SELF_DELETE', id, '');
    return { ok: true };
  });
}

/** A player's own saved days for one appointment event. */
function api_load(device, token, eventId) {
  return run_(device, false, function () {
    var id = requireSession_(token), days = {};
    for (var d = 1; d <= 5; d++) days[d] = { slots: [], assigned: null };
    rows_('AVAIL').forEach(function (r) {
      if (String(r[0]) === id && String(r[2]) === String(eventId))
        days[r[3]] = { slots: parseOffs_(r[4]), assigned: hasVal_(r[6]) ? Number(r[6]) : null };
    });
    return { ok: true, days: days };
  });
}

/**
 * Saves all five days at once. days = {1:{slots:[..],assigned:n|null,touched:bool}, ...}
 * "touched" says the player changed their own assigned slot on this visit. If they
 * did not, the saved value is kept, so a leader's assignment is never wiped by a
 * player who had the page open from before.
 */
function api_save(device, token, eventId, days) {
  return run_(device, true, function () {
    var id = requireSession_(token), prof = profileOf_(id), ev = eventById_(eventId);
    if (!ev || ev.kingdom !== prof.kingdom || ev.mode !== 'Appointment' || ev.status === 'Cancelled') fail_('That event is not open for changes.');
    if (ev.status === 'Locked') fail_('A leader locked this event. Changes are closed.');
    if (evState_(ev, Date.now()) === 'ended') fail_('That prep week has already ended.');

    var existing = {};     // day -> {row, assigned}
    rows_('AVAIL').forEach(function (r) {
      if (String(r[0]) === id && String(r[2]) === String(eventId)) existing[r[3]] = { row: r._row, assigned: r[6] };
    });
    var now = nowIso_(), toDelete = [], total = 0;
    for (var d = 1; d <= 5; d++) {
      var day = (days && days[d]) || { slots: [], assigned: null };
      var valid = {}; offsetsFor_(d).forEach(function (o) { valid[o] = true; });
      var seen = {}, slots = [];
      (day.slots || []).forEach(function (o) { o = Number(o); if (valid[o] && !seen[o]) { seen[o] = true; slots.push(o); } });
      slots.sort(function (a, b) { return a - b; });
      var asg;
      if (day.touched) asg = (day.assigned === null || day.assigned === undefined || day.assigned === '') ? '' : Number(day.assigned);
      else asg = existing[d] && hasVal_(existing[d].assigned) ? existing[d].assigned : '';
      if (asg !== '' && !valid[asg]) fail_('That assigned slot is not valid for day ' + d + '.');
      total += slots.length;
      if (!slots.length && asg === '') { if (existing[d]) toDelete.push(existing[d].row); continue; }
      var row = [id, prof.kingdom, String(eventId), d, slots.join(','), slots.map(fmtOff_).join(' '), asg, now];
      if (existing[d]) put_('AVAIL', existing[d].row, row); else add_('AVAIL', row);
    }
    if (toDelete.length) delRows_('AVAIL', toDelete);
    log_('SAVE', id, eventId + ', ' + total + ' slots');
    try { rebuildCoverage_(); } catch (e) { log_('COVERAGE_FAIL', id, String(e.message).slice(0, 100)); }
    return { ok: true, total: total };
  });
}

function api_setTz(device, token, tz) {
  return run_(device, false, function () {
    var id = requireSession_(token);
    if (!validTz_(tz)) fail_('That time zone is not recognised.');
    var r = findRow_('PLAYERS', id);
    if (r > 0) sh_('PLAYERS').getRange(r, 4).setValue(tz);
    return { ok: true };
  });
}

/* ============================================================================
 * PUBLIC API — LEADERS
 * Every function starts with requireLeader_(): the server, not the page,
 * decides who may do what.
 * ========================================================================== */

function allowedKingdoms_(id) {
  var s = scopeOf_(id);
  return rows_('KINGDOMS').filter(function (r) { return s.all || s.kds.indexOf(String(r[0])) > -1; })
    .map(function (r) { return { id: String(r[0]), name: String(r[1]) }; });
}

/** One big load for the panel: settings, alliances, types, events and the roster. */
function api_ldr_overview(device, token, kingdom) {
  return run_(device, false, function () {
    var id = requireSession_(token), list = allowedKingdoms_(id);
    if (!list.length) fail_('You are not a leader.', 'DENIED');
    var kd = String(kingdom || list[0].id);
    requireLeader_(token, kd);
    var k = kingdomRow_(kd), now = Date.now(), ro = {};
    rows_('ROSTER').forEach(function (r) { if (String(r[1]) === kd) ro[String(r[0])] = r; });
    var roster = rows_('PLAYERS').filter(function (r) { return String(r[2]) === kd; }).map(function (r) {
      var x = ro[String(r[0])];
      return { ksid: String(r[0]), name: String(r[1]), alliance: x ? String(x[2]) : '', legion: x ? String(x[3]) : '', role: x ? String(x[4]) : 'Pending',
        channel: x ? String(x[5]) : 'Discord', created: String(r[4]), lastSeen: String(r[5]) };
    });
    var events = eventsOf_(kd).filter(function (e) { return e.end >= now - 30 * 864e5; }).map(function (e) { delete e._row; return e; });
    return { ok: true, you: id, kingdoms: list, kingdom: kd,
      settings: { name: String(k[1]), active: yes_(k[2]), discordServer: String(k[3]), channel: String(k[4]), serverStart: String(k[5] || ''), serverDay: serverDay_(k[5], now) },
      alliances: allianceList_(kd, false).map(function (a) { delete a._row; return a; }),
      types: typesList_(kd, false).map(function (t) { delete t._row; return t; }),
      events: events, roster: roster, titles: DAY_TITLES };
  });
}

function evRow_(id, kd, ty, aud, al, lg, start, end, status, note, label, series) {
  return [id, kd, ty.name, ty.mode, aud, al, lg, isoOf_(start), isoOf_(end), status, note, nowIso_(), label, series];
}
/** Create or edit an event.
 *  e = {id?, kingdom, type, audience, alliance, legion, start(ms UTC), duration(min), note, label, status,
 *       repeatEvery (days) + repeatCount (total events)  -> only when creating a Group event,
 *       scope: 'one' | 'later'  -> only when editing an event that belongs to a repeat series}
 *  WHY repeats are plain events: alliances move dates and times all the time, so
 *  every occurrence must stay editable and cancellable on its own. */
function api_ldr_eventSave(device, token, e) {
  return run_(device, true, function () {
    e = e || {};
    var kd = String(e.kingdom || ''), id = requireLeader_(token, kd);
    var ty = typeOf_(kd, e.type), old = null;
    if (e.id) { old = eventById_(e.id); if (!old || old.kingdom !== kd) fail_('That event was not found.'); }
    if (!ty || (!ty.active && !(old && old.type === ty.name))) fail_('Pick an event type.');
    var start = Number(e.start);
    if (!isFinite(start) || start < Date.UTC(2020, 0, 1)) fail_('Pick a start date and time (UTC).');
    var aud = String(e.audience || 'Kingdom'), al = '', lg = '', end, dur = 0, status = String(e.status || 'Active');
    if (ty.mode === 'Appointment') {
      aud = 'Kingdom';
      if (start % 864e5 !== 0) fail_('A KvK prep event must start at 00:00 UTC on its first day (a Monday).');
      end = start + CFG.PREP_HOURS * 36e5;
      if (['Active', 'Locked', 'Cancelled'].indexOf(status) < 0) status = 'Active';
    } else {
      if (['Kingdom', 'Alliance', 'Legion'].indexOf(aud) < 0) fail_('Pick who the event is for.');
      if (aud !== 'Kingdom') { al = resolveAlliance_(kd, e.alliance); if (!al) fail_('Pick an alliance.'); }
      if (aud === 'Legion') { lg = String(e.legion); if (lg !== '1' && lg !== '2') fail_('Pick legion 1 or 2.'); }
      dur = Math.max(5, Math.min(4320, parseInt(e.duration, 10) || 60));
      end = start + dur * 60000;
      if (['Active', 'Cancelled'].indexOf(status) < 0) status = 'Active';
    }
    var clean = function (s, n) { return String(s || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n); };
    var note = clean(e.note, 200), label = ty.mode === 'Appointment' ? '' : clean(e.label, 24);
    if (old) {
      var ids = [old.id];
      if (String(e.scope) === 'later' && old.series && ty.mode === 'Group') {
        // "this and all later": same changes, and every later one moves by the same amount of time
        var delta = start - old.start;
        eventsOf_(kd).forEach(function (o) {
          if (o.series === old.series && o.id !== old.id && o.start > old.start) {
            var s2 = o.start + delta;
            put_('EVENTS', o._row, evRow_(o.id, kd, ty, aud, al, lg, s2, s2 + dur * 60000, o.status, note, label, o.series));
            ids.push(o.id);
          }
        });
      }
      put_('EVENTS', old._row, evRow_(old.id, kd, ty, aud, al, lg, start, end, status, note, label, old.series));
      bumpVer_(); log_('EVENT_SAVE', id, old.id + ' ' + ty.name + ' ' + isoOf_(start) + (ids.length > 1 ? ' +' + (ids.length - 1) + ' later' : ''));
      return { ok: true, id: old.id, count: ids.length };
    }
    var every = parseInt(e.repeatEvery, 10) || 0, times = parseInt(e.repeatCount, 10) || 1, series = '';
    if (every > 0 && times > 1) {
      if (ty.mode !== 'Group') fail_('Only group events can repeat.');
      if (every > 60) fail_('Repeat every 1 to 60 days.');
      if (times > 30) fail_('Create at most 30 events at once.');
      series = nextSeriesId_();
    } else { times = 1; every = 0; }
    var first = '';
    for (var i = 0; i < times; i++) {
      var s = start + i * every * 864e5, row = evRow_(nextEventId_(), kd, ty, aud, al, lg, s, s + (end - start), status, note, label, series);
      add_('EVENTS', row); if (!first) first = row[0];
    }
    bumpVer_(); log_('EVENT_SAVE', id, first + ' ' + ty.name + ' ' + isoOf_(start) + (times > 1 ? ' x' + times + ' every ' + every + 'd' : ''));
    return { ok: true, id: first, count: times };
  });
}

function api_ldr_eventStatus(device, token, kingdom, eventId, status, scope) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom), ev = eventById_(eventId);
    if (!ev || ev.kingdom !== String(kingdom)) fail_('That event was not found.');
    if (['Active', 'Locked', 'Cancelled'].indexOf(status) < 0) fail_('Unknown status.');
    if (status === 'Locked' && ev.mode !== 'Appointment') fail_('Only KvK prep events can be locked.');
    var hit = [ev];
    if (String(scope) === 'later' && ev.series) eventsOf_(kingdom).forEach(function (o) { if (o.series === ev.series && o.id !== ev.id && o.start > ev.start) hit.push(o); });
    hit.forEach(function (o) {
      sh_('EVENTS').getRange(o._row, 10).setValue(status);
      sh_('EVENTS').getRange(o._row, 12).setValue(nowIso_());
    });
    bumpVer_(); log_('EVENT_STATUS', id, eventId + ' ' + status + (hit.length > 1 ? ' +' + (hit.length - 1) + ' later' : ''));
    return { ok: true, count: hit.length };
  });
}

/** Sets a player's alliance, legion and role. f = {alliance, legion, role} */
function api_ldr_rosterSave(device, token, kingdom, ksid, f) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom), kd = String(kingdom);
    var pr = rows_('PLAYERS').filter(function (r) { return String(r[0]) === String(ksid) && String(r[2]) === kd; })[0];
    if (!pr) fail_('That player is not in this kingdom.');
    f = f || {};
    var al = f.alliance ? resolveAlliance_(kd, f.alliance) : '';
    if (f.alliance && !al) fail_('Unknown alliance tag.');
    var lg = String(f.legion || ''); if (['', '1', '2'].indexOf(lg) < 0) fail_('Legion must be 1 or 2.');
    var role = String(f.role || 'Pending'); if (['Starter', 'Sub', 'Pending'].indexOf(role) < 0) fail_('Role must be Starter, Sub or Pending.');
    var ro = rosterRow_(ksid), row = [String(ksid), kd, al, lg, role, ro ? String(ro[5]) : 'Discord', nowIso_()];
    if (ro) put_('ROSTER', ro._row, row); else add_('ROSTER', row);
    log_('ROSTER_SAVE', id, ksid + ' ' + al + ' L' + lg + ' ' + role);
    return { ok: true };
  });
}

/** A leader removes a player from the portal completely (deletion on request). */
function api_ldr_playerDelete(device, token, kingdom, ksid) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom);
    var pr = rows_('PLAYERS').filter(function (r) { return String(r[0]) === String(ksid) && String(r[2]) === String(kingdom); })[0];
    if (!pr) fail_('That player is not in this kingdom.');
    if (isLeader_(scopeOf_(ksid))) fail_('That player is a leader. The owner must remove their leader rights first.');
    purgePlayer_(ksid);
    log_('PLAYER_DELETE', id, String(ksid));
    return { ok: true };
  });
}

/* ---- Appointment slots: who is available, who got which slot ---- */
function slotsView_(kd, eventId, day) {
  var names = {}, map = {}, withSlots = {}, assignedIds = {};
  rows_('PLAYERS').forEach(function (r) { if (String(r[2]) === String(kd)) names[String(r[0])] = String(r[1]); });
  function cell(o) { return map[o] || (map[o] = { o: o, avail: [], assigned: '' }); }
  rows_('AVAIL').forEach(function (r) {
    if (String(r[2]) !== String(eventId) || Number(r[3]) !== Number(day) || !names[String(r[0])]) return;
    var pid = String(r[0]), offs = parseOffs_(r[4]);
    offs.forEach(function (o) { cell(o).avail.push(pid); });
    if (offs.length) withSlots[pid] = true;
    if (hasVal_(r[6])) { cell(Number(r[6])).assigned = pid; assignedIds[pid] = true; }
  });
  var slots = Object.keys(map).map(Number).sort(function (a, b) { return a - b; }).map(function (o) { return map[o]; });
  var unassigned = Object.keys(withSlots).filter(function (p) { return !assignedIds[p]; });
  return { ok: true, eventId: eventId, day: Number(day), slots: slots, names: names, unassigned: unassigned };
}
function apptGuard_(kd, eventId, day) {
  var ev = eventById_(eventId);
  if (!ev || ev.kingdom !== String(kd) || ev.mode !== 'Appointment') fail_('That event was not found.');
  if (!(Number(day) >= 1 && Number(day) <= 5)) fail_('Day must be 1 to 5.');
  return ev;
}
function api_ldr_slots(device, token, kingdom, eventId, day) {
  return run_(device, false, function () {
    requireLeader_(token, kingdom); apptGuard_(kingdom, eventId, day);
    return slotsView_(kingdom, eventId, day);
  });
}
/** Gives one slot to one player (ksid '' empties the slot). One player per slot, one slot per player per day. */
function api_ldr_assign(device, token, kingdom, eventId, day, offset, ksid) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom), kd = String(kingdom), now = nowIso_();
    apptGuard_(kd, eventId, day);
    offset = Number(offset); day = Number(day);
    if (offsetsFor_(day).indexOf(offset) < 0) fail_('That slot does not exist on this day.');
    var sh = sh_('AVAIL'), mine = null;
    rows_('AVAIL').forEach(function (r) {
      if (String(r[2]) !== String(eventId) || Number(r[3]) !== day) return;
      if (ksid && String(r[0]) === String(ksid)) { mine = r; return; }
      if (hasVal_(r[6]) && Number(r[6]) === offset) sh.getRange(r._row, 7, 1, 2).setValues([['', now]]);   // empty the slot for anyone else
    });
    if (ksid) {
      var pr = rows_('PLAYERS').filter(function (r) { return String(r[0]) === String(ksid) && String(r[2]) === kd; })[0];
      if (!pr) fail_('That player is not in this kingdom.');
      if (mine) sh.getRange(mine._row, 7, 1, 2).setValues([[offset, now]]);      // this also moves them off any earlier slot that day
      else add_('AVAIL', [String(ksid), kd, String(eventId), day, '', '', offset, now]);
    }
    log_('ASSIGN', id, eventId + ' d' + day + ' ' + fmtOff_(offset) + ' -> ' + (ksid || 'empty'));
    return slotsView_(kd, eventId, day);
  });
}

/* ---- Alliances, event types, kingdom settings ---- */
/** a = {oldTag?, tag, aliases:'A,B', active}. Renaming keeps the old tag as an alias and updates roster + events. */
function api_ldr_allianceSave(device, token, kingdom, a) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom), kd = String(kingdom); a = a || {};
    var tag = cleanTag_(a.tag);
    if (tag.length < 2) fail_('Alliance tag needs 2–6 letters or numbers.');
    var list = allianceList_(kd, false), cur = null;
    list.forEach(function (x) { if (a.oldTag && x.tag === cleanTag_(a.oldTag)) cur = x; });
    list.forEach(function (x) { if (x.tag === tag && (!cur || x._row !== cur._row)) fail_('That tag already exists.'); });
    var aliases = String(a.aliases || '').split(',').map(cleanTag_).filter(function (x, i, arr) { return x && x !== tag && arr.indexOf(x) === i; });
    var active = a.active === false || String(a.active).toLowerCase() === 'no' ? 'No' : 'Yes';
    if (cur) {
      if (cur.tag !== tag) {
        if (aliases.indexOf(cur.tag) < 0) aliases.push(cur.tag);                      // keep the old name working
        rows_('ROSTER').forEach(function (r) { if (String(r[1]) === kd && String(r[2]) === cur.tag) sh_('ROSTER').getRange(r._row, 3).setValue(tag); });
        rows_('EVENTS').forEach(function (r) { if (String(r[1]) === kd && String(r[5]) === cur.tag) sh_('EVENTS').getRange(r._row, 6).setValue(tag); });
      }
      put_('ALLIANCES', cur._row, [kd, tag, aliases.join(','), active]);
    } else add_('ALLIANCES', [kd, tag, aliases.join(','), active]);
    bumpVer_(); log_('ALLIANCE_SAVE', id, kd + ' ' + (a.oldTag || '-') + ' -> ' + tag);
    return { ok: true };
  });
}
/** t = {oldName?, name, mode:'Group'|'Appointment', active}. The mode of an existing type cannot change. */
function api_ldr_typeSave(device, token, kingdom, t) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom), kd = String(kingdom); t = t || {};
    var name = String(t.name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 30);
    if (!name) fail_('Give the event type a name.');
    var list = typesList_(kd, false), cur = null;
    list.forEach(function (x) { if (t.oldName && x.name === String(t.oldName)) cur = x; });
    list.forEach(function (x) { if (x.name.toLowerCase() === name.toLowerCase() && (!cur || x._row !== cur._row)) fail_('That event type already exists.'); });
    var active = t.active === false || String(t.active).toLowerCase() === 'no' ? 'No' : 'Yes';
    var hint = String(t.hint || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
    var uday = Math.max(0, Math.min(999, parseInt(t.unlockDay, 10) || 0)) || '';
    if (cur) {
      if (cur.name !== name) rows_('EVENTS').forEach(function (r) { if (String(r[1]) === kd && String(r[2]) === cur.name) sh_('EVENTS').getRange(r._row, 3).setValue(name); });
      put_('TYPES', cur._row, [kd, name, cur.mode, active, hint, uday]);
    } else {
      var mode = t.mode === 'Appointment' ? 'Appointment' : 'Group';
      add_('TYPES', [kd, name, mode, active, hint, uday]);
    }
    bumpVer_(); log_('TYPE_SAVE', id, kd + ' ' + name);
    return { ok: true };
  });
}
/** s = {name, discordServer, channel, serverStart}. Discord IDs are digits only (or blank). */
function api_ldr_kingdomSave(device, token, kingdom, s) {
  return run_(device, true, function () {
    var id = requireLeader_(token, kingdom), k = kingdomRow_(kingdom); s = s || {};
    var name = String(s.name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 30) || ('Kingdom ' + kingdom);
    var srv = String(s.discordServer || '').trim(), ch = String(s.channel || '').trim();
    if ((srv && !/^\d{15,22}$/.test(srv)) || (ch && !/^\d{15,22}$/.test(ch))) fail_('Discord IDs are long numbers (15–22 digits).');
    var st = String(s.serverStart || '').trim();
    if (st && (!/^\d{4}-\d{2}-\d{2}$/.test(st) || !isFinite(Date.parse(st + 'T00:00:00Z')) || Date.parse(st + 'T00:00:00Z') > Date.now() + 864e5 || Date.parse(st + 'T00:00:00Z') < Date.UTC(2024, 0, 1)))
      fail_('Server start must be a real date (YYYY-MM-DD), not in the future.');
    put_('KINGDOMS', k._row, [String(kingdom), name, k[2], srv, ch, st]);
    bumpVer_(); log_('KINGDOM_SAVE', id, String(kingdom));
    return { ok: true };
  });
}

/* ----------------------------------------------------------------------------
 * BOT FEED — read-only JSON. No Discord IDs, emails, codes or player names.
 * Link: <web app URL>?feed=1[&kingdom=321][&since=<version>][&key=<feed key>]
 * "since" lets the bot skip work: if nothing changed it gets {unchanged:true}.
 * -------------------------------------------------------------------------- */
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function feed_(e) {
  var q = e.parameter || {}, key = props_().getProperty('FEED_KEY');
  if (key && !safeEq_(q.key || '', key)) return json_({ ok: false, error: 'A feed key is required.' });
  var ver = Number(props_().getProperty('DATA_VER') || 0);
  if (q.since !== undefined && String(q.since) === String(ver)) return json_({ format: 'herald-feed/1', version: ver, unchanged: true });
  var now = Date.now();
  var ks = rows_('KINGDOMS').filter(function (r) { return yes_(r[2]) && (!q.kingdom || String(r[0]) === String(q.kingdom)); }).map(function (r) {
    var kd = String(r[0]);
    return {
      id: kd, name: String(r[1]), discordServerId: String(r[3]), defaultChannelId: String(r[4]), serverStart: String(r[5] || ''),
      alliances: allianceList_(kd, false).map(function (a) { return { tag: a.tag, aliases: a.aliases, active: a.active }; }),
      eventTypes: typesList_(kd, false).map(function (t) { return { name: t.name, mode: t.mode, active: t.active, unlockDay: t.unlockDay }; }),
      events: eventsOf_(kd).filter(function (ev) { return ev.end >= now - 864e5; }).map(function (ev) {
        return { id: ev.id, type: ev.type, mode: ev.mode, audience: ev.audience, alliance: ev.alliance, legion: ev.legion,
          startUtc: isoOf_(ev.start), endUtc: isoOf_(ev.end), status: ev.status, note: ev.note, label: ev.label, seriesId: ev.series };
      })
    };
  });
  return json_({ format: 'herald-feed/1', version: ver, generatedAt: new Date().toISOString(), kingdoms: ks });
}

/* ---------------------------------------------------------------------------
 * EMAIL (optional): verify an address, and use it to reset a forgotten code.
 * The address is kept in Script Properties only; the Sheet just says Yes/No.
 * ------------------------------------------------------------------------- */
function mailGate_(id, device) {
  var c = cache_(), p = props_(), M = CFG.MAIL;
  if (MailApp.getRemainingDailyQuota() <= M.RESERVE) fail_('Email is paused for today. Please try again tomorrow.');
  if (c.get('MCD_' + id)) fail_('A code was sent recently. Wait 10 minutes before asking again.');
  var today = ymd_(Date.now()), raw = p.getProperty('MD_' + id) || '', n = 0;
  if (raw.indexOf(today + ':') === 0) n = Number(raw.split(':')[1]);
  if (n >= M.PER_DAY) fail_('Daily email limit reached for this KS ID.');
  var hk = 'MH_' + String(device || 'x').slice(0, 40), h = Number(c.get(hk) || 0);
  if (h >= M.PER_HOUR_DEVICE) fail_('Too many emails from this device. Try again in an hour.');
  return { today: today, n: n, hk: hk, h: h };
}
function mailRecord_(id, g) {
  var c = cache_();
  c.put('MCD_' + id, '1', CFG.MAIL.COOLDOWN_SEC);
  c.put(g.hk, String(g.h + 1), 3600);
  props_().setProperty('MD_' + id, g.today + ':' + (g.n + 1));
}
function putOtp_(key, extra) {
  var otp = randDigits_(6), o = { h: sha256_(otp + '|' + pepper_()), tries: 0 };
  for (var k in extra) o[k] = extra[k];
  cache_().put(key, JSON.stringify(o), CFG.MAIL.OTP_TTL_SEC);
  return otp;
}
function checkOtp_(key, otp) {
  var c = cache_(), raw = c.get(key);
  if (!raw) fail_('That code expired. Ask for a new one.');
  var o = JSON.parse(raw);
  if (o.tries >= CFG.MAIL.OTP_TRIES) { c.remove(key); fail_('Too many wrong tries. Ask for a new code.'); }
  if (!safeEq_(sha256_(String(otp || '').trim() + '|' + pepper_()), o.h)) {
    o.tries++; c.put(key, JSON.stringify(o), CFG.MAIL.OTP_TTL_SEC);
    fail_('Wrong code.');
  }
  c.remove(key);
  return o;
}

/** Step 1 of adding an email: send a 6-digit code to it. */
function api_emailRequest(device, token, email) {
  return run_(device, false, function () {
    var id = requireSession_(token);
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) fail_('That email address does not look right.');
    var g = mailGate_(id, device);
    var otp = putOtp_('OTPV_' + id, { email: email });
    MailApp.sendEmail(email, 'HERALD email check', 'Your HERALD code is ' + otp + '. It works for 10 minutes.\nIf you did not ask for this, ignore this email.');
    mailRecord_(id, g);
    log_('EMAIL_SENT', id, 'verify');
    return { ok: true };
  });
}
/** Step 2: enter the code. The address is then saved as verified. */
function api_emailVerify(device, token, otp) {
  return run_(device, false, function () {
    var id = requireSession_(token), o = checkOtp_('OTPV_' + id, otp);
    props_().setProperty('EM_' + id, JSON.stringify({ email: o.email, verified: true }));
    var r = findRow_('PLAYERS', id);
    if (r > 0) sh_('PLAYERS').getRange(r, 7).setValue('Verified');
    log_('EMAIL_VERIFIED', id, '');
    return { ok: true, profile: profileOf_(id) };
  });
}
/** Forgot code, step 1. The reply is always the same so nobody can probe which IDs exist. */
function api_resetRequest(device, ksid) {
  return run_(device, false, function () {
    var id = String(ksid || '').trim(), generic = { ok: true, message: 'If that KS ID has a verified email, a code was sent.' };
    if (!validId_(id)) return generic;
    var raw = props_().getProperty('EM_' + id);
    if (!raw) return generic;
    var o = JSON.parse(raw);
    if (!o.verified) return generic;
    var g = mailGate_(id, device);
    var otp = putOtp_('OTPR_' + id, {});
    MailApp.sendEmail(o.email, 'HERALD edit code reset', 'Your reset code is ' + otp + '. It works for 10 minutes.\nIf you did not ask for this, ignore this email.');
    mailRecord_(id, g);
    log_('EMAIL_SENT', id, 'reset');
    return generic;
  });
}
/** Forgot code, step 2: code + a new edit code. */
function api_resetConfirm(device, ksid, otp, newCode) {
  return run_(device, true, function () {
    var id = String(ksid || '').trim();
    if (!validId_(id) || !props_().getProperty('PW_' + id)) fail_('That code did not work.');
    newCode = String(newCode || '');
    if (newCode.length < CFG.CODE_MIN || newCode.length > CFG.CODE_MAX) fail_('Edit code must be ' + CFG.CODE_MIN + '–' + CFG.CODE_MAX + ' characters.');
    checkOtp_('OTPR_' + id, otp);
    var salt = randHex_(24);
    props_().setProperty('PW_' + id, salt + ':' + hashCode_(newCode, salt));
    cache_().remove('LOCK_' + id); cache_().remove('FAIL_' + id);
    log_('RESET_DONE', id, 'by email');
    return { ok: true };
  });
}
/** Change the edit code while signed in. */
function api_changeCode(device, token, oldCode, newCode) {
  return run_(device, true, function () {
    var id = requireSession_(token), stored = props_().getProperty('PW_' + id).split(':');
    if (!safeEq_(hashCode_(String(oldCode || ''), stored[0]), stored[1])) fail_('Current edit code is wrong.');
    newCode = String(newCode || '');
    if (newCode.length < CFG.CODE_MIN || newCode.length > CFG.CODE_MAX) fail_('Edit code must be ' + CFG.CODE_MIN + '–' + CFG.CODE_MAX + ' characters.');
    var salt = randHex_(24);
    props_().setProperty('PW_' + id, salt + ':' + hashCode_(newCode, salt));
    log_('CODE_CHANGED', id, '');
    return { ok: true };
  });
}


/* ----------------------------------------------------------------------------
 * COVERAGE TAB — how many players picked each slot (only slots someone picked).
 * A leader or the bot can read this to see where players are available.
 * -------------------------------------------------------------------------- */
function rebuildCoverage_() {
  var map = {};
  rows_('AVAIL').forEach(function (r) {
    parseOffs_(r[4]).forEach(function (o) {
      var key = r[1] + '|' + r[2] + '|' + r[3] + '|' + o;
      (map[key] = map[key] || []).push(String(r[0]));
    });
  });
  var out = Object.keys(map).map(function (k) {
    var p = k.split('|');
    return { kd: p[0], ev: p[1], day: Number(p[2]), off: Number(p[3]), ids: map[k] };
  }).sort(function (a, b) {
    return (a.kd < b.kd ? -1 : a.kd > b.kd ? 1 : 0) || (a.ev < b.ev ? -1 : a.ev > b.ev ? 1 : 0) || a.day - b.day || a.off - b.off;
  }).map(function (x) {
    return [x.kd, x.ev, x.day, fmtOff_(x.off), x.ids.length, x.ids.join(', ')];
  });
  var sh = sh_('COVER');
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 6).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, 6).setValues(out);
}

/* ============================================================================
 * OWNER MENU (Sheet owner only — the menu only exists inside the Sheet)
 * Run these from the Portal Settings menu, not from the script editor:
 * the pop-up boxes only work inside the Sheet.
 * ========================================================================== */
function ask_(title, msg) {
  var ui = SpreadsheetApp.getUi(), r = ui.prompt(title, msg, ui.ButtonSet.OK_CANCEL);
  return r.getSelectedButton() === ui.Button.OK ? r.getResponseText().trim() : null;
}
function say_(title, msg) {
  try { SpreadsheetApp.getUi().alert(title, msg, SpreadsheetApp.getUi().ButtonSet.OK); }
  catch (e) { Logger.log(title + ': ' + msg); }          // when run from the editor there is no pop-up, so log it instead
}
function yesNo_(title, msg) {
  var ui = SpreadsheetApp.getUi();
  return ui.alert(title, msg, ui.ButtonSet.YES_NO) === ui.Button.YES;
}

/** Run once. Creates every tab and adds kingdom 321 with its four alliances and the default event types. */
function setupHerald() {
  applyHeraldName();                                      // names the Sheet file (safe to repeat)
  Object.keys(T).forEach(function (k) { sh_(k); });
  // Kingdom 321 starts with the Swordland and Tri-Alliance events ON (they existed before the catalog).
  var made = seedKingdom_('321', 'Kingdom 321', ['APT', 'NXT', 'WPX', 'GOD'], ['Swordland Summit League', 'Swordland Showdown', 'Tri-Alliance Clash']);
  rows_('KINGDOMS').forEach(function (r) { syncCatalog_(r[0]); });   // upgrade step: renames old types, adds the catalog (switched OFF), never touches what is already on or off
  bumpVer_();
  pepper_();                                              // creates the hashing secret now so it exists before the first sign-in
  log_('SETUP', '', made ? 'seeded 321' : 'tabs and event catalog checked');
  say_('Setup done', 'All tabs exist and the event catalog is up to date.' + (made ? '\nKingdom 321 was added with APT, NXT, WPX, GOD.' : '\nKingdom 321 already existed. Its data was kept.') + '\n\nNext: Portal Settings → 2. Create the owner account… (skip if you already did).');
}

/**
 * Names the spreadsheet file with the full HERALD title.
 * Tab names are NOT touched on purpose: the script finds every tab by its
 * name, so renaming one here would break it. Safe to run any number of times.
 * Can be run from the editor or from the Portal Settings menu.
 */
function applyHeraldName() {
  SpreadsheetApp.getActiveSpreadsheet().rename('📯 HERALD: Hub for Event Reminders, Alliance Legions & Duties 📯');
}

/** Creates your own player account with a one-time code, and makes it the owner (all kingdoms). */
function menuCreateOwner() {
  var id = ask_('Owner account', 'Your KS ID (digits):'); if (!id) return;
  if (!validId_(id)) return say_('Not saved', 'KS ID must be 4–12 digits.');
  if (props_().getProperty('PW_' + id)) return say_('Not saved', 'That KS ID is already registered. To make it a leader use "Add a leader…" and type * for every kingdom.');
  var name = ask_('Owner account', 'Your in-game name:'); if (!name) return;
  var kd = ask_('Owner account', 'Your home kingdom number (it must already exist, e.g. 321):'); if (!kd) return;
  kd = String(parseInt(kd, 10));
  if (!kingdomRow_(kd)) return say_('Not saved', 'Kingdom ' + kd + ' does not exist yet. Run step 1 or "Add a kingdom…" first.');
  var temp = randHex_(10).toUpperCase(), salt = randHex_(24), now = nowIso_();
  props_().setProperty('PW_' + id, salt + ':' + hashCode_(temp, salt));
  add_('PLAYERS', [id, name.slice(0, 24), kd, 'UTC', now, now, 'No']);
  add_('ROSTER', [id, kd, '', '', 'Pending', 'Discord', now]);
  add_('ADMINS', [id, '*', 'Owner']);
  log_('OWNER_CREATED', id, '');
  say_('Owner account ready', 'Sign in on the web page with:\n\nKS ID: ' + id + '\nEdit code: ' + temp + '\n\nThen open "Email & edit code" and change the code to your own.');
}

function menuAddKingdom() {
  var kd = ask_('Add a kingdom', 'Kingdom number:'); if (!kd) return;
  kd = String(parseInt(kd, 10));
  if (!/^\d{1,5}$/.test(kd) || kd === '0') return say_('Not saved', 'That is not a kingdom number.');
  if (kingdomRow_(kd)) return say_('Not saved', 'Kingdom ' + kd + ' already exists.');
  var tags = ask_('Add a kingdom', 'Alliance tags, separated by commas (you can leave this empty and let the leaders add them):');
  if (tags === null) return;
  var list = tags.split(',').map(cleanTag_).filter(function (x, i, a) { return x.length >= 2 && a.indexOf(x) === i; });
  seedKingdom_(kd, 'Kingdom ' + kd, list);
  log_('KINGDOM_ADDED', '', kd);
  say_('Added', 'Kingdom ' + kd + ' is ready with the event catalog (only KvK Prep is on; its leaders switch on the rest)' + (list.length ? ' and tags ' + list.join(', ') : '') + '.\nNext: "Add a leader…" so someone from that kingdom can run it.');
}

function menuAddLeader() {
  var id = ask_('Add a leader', 'KS ID of the person (they must have registered on the page first):'); if (!id) return;
  var pr = rows_('PLAYERS').filter(function (r) { return String(r[0]) === id; })[0];
  if (!pr) return say_('Not found', 'No registered player has that KS ID. Ask them to register on the page first.');
  var sc = ask_('Add a leader', 'Which kingdom may they run? Type its number, or * for every kingdom.\n(Registered as: ' + pr[1] + ', kingdom ' + pr[2] + ')');
  if (!sc) return;
  sc = sc.trim() === '*' ? '*' : String(parseInt(sc, 10));
  if (sc !== '*' && !kingdomRow_(sc)) return say_('Not saved', 'Kingdom ' + sc + ' does not exist.');
  if (!yesNo_('Please confirm', 'Make ' + pr[1] + ' (KS ID ' + id + ') a leader of ' + (sc === '*' ? 'EVERY kingdom' : 'kingdom ' + sc) + '?\nThey will see player names and can change events and rosters.')) return;
  add_('ADMINS', [id, sc, 'Added ' + nowIso_().slice(0, 10)]);
  log_('LEADER_ADDED', id, sc);
  say_('Done', pr[1] + ' now sees a Leader Panel button after signing in again.');
}
function menuRemoveLeader() {
  var id = ask_('Remove a leader', 'KS ID to remove from the leader list:'); if (!id) return;
  var rows = rows_('ADMINS'), mine = rows.filter(function (r) { return String(r[0]) === id; });
  if (!mine.length) return say_('Not found', 'That KS ID is not a leader.');
  var owners = rows.filter(function (r) { return String(r[1]).trim() === '*'; });
  var removesOwner = mine.some(function (r) { return String(r[1]).trim() === '*'; });
  if (removesOwner && owners.length <= mine.length) return say_('Not removed', 'That would leave nobody with access to every kingdom.');
  delRows_('ADMINS', mine.map(function (r) { return r._row; }));
  log_('LEADER_REMOVED', id, '');
  say_('Removed', 'They are a normal player again (effective the next time they sign in).');
}
function menuResetCode() {
  var id = ask_("Reset a player's code", 'KS ID:'); if (!id) return;
  if (!validId_(id) || !props_().getProperty('PW_' + id)) return say_('Not found', 'No registered player has that KS ID.');
  var temp = randHex_(8).toUpperCase(), salt = randHex_(24);
  props_().setProperty('PW_' + id, salt + ':' + hashCode_(temp, salt));
  cache_().remove('LOCK_' + id); cache_().remove('FAIL_' + id);
  log_('ADMIN_RESET', id, '');
  say_('Temporary code', 'Give this to the player (they should change it after signing in):\n\n' + temp);
}
function menuFeed() {
  var url = ScriptApp.getService().getUrl() || '(deploy the web app first)', key = props_().getProperty('FEED_KEY');
  var act = ask_('Bot feed', 'Feed link:\n' + url + '?feed=1' + (key ? '&key=' + key : '') + '\n\nKey is ' + (key ? 'ON' : 'OFF (anyone with the link can read the schedule)') +
    '.\nType NEW to create a new key, OFF to remove the key, or leave blank to just close.');
  if (act === null || act === '') return;
  if (act.toUpperCase() === 'NEW') { key = randHex_(24); props_().setProperty('FEED_KEY', key); log_('FEED_KEY', '', 'new'); say_('New key', 'Feed link:\n' + url + '?feed=1&key=' + key); }
  else if (act.toUpperCase() === 'OFF') { props_().deleteProperty('FEED_KEY'); log_('FEED_KEY', '', 'off'); say_('Key removed', 'The feed is open to anyone with the link.'); }
}
function menuRebuildCoverage() { rebuildCoverage_(); say_('Done', 'Coverage tab rebuilt.'); }
function menuStatus() {
  var c = cache_(), pw = props_().getKeys().filter(function (k) { return k.indexOf('PW_') === 0; }).length;
  say_('Protection status',
    'Version: ' + VERSION + ' "' + RELEASE + '"\nRegistered players: ' + pw +
    '\nCircuit breaker: ' + (c.get('BRK_OPEN') ? 'OPEN (pausing writers)' : 'closed (normal)') +
    '\nEmail quota left today: ' + MailApp.getRemainingDailyQuota() + ' (reserve ' + CFG.MAIL.RESERVE + ')' +
    '\nBot feed key: ' + (props_().getProperty('FEED_KEY') ? 'on' : 'off') +
    '\nFeed data version: ' + (props_().getProperty('DATA_VER') || 0));
}