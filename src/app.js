/* Card Offers demo UI. Every ranking, status, funding and reward decision comes from
 * OffersRanker (src/ranker.js) through the simulated local API below. */
(function () {
  'use strict';

  var R = window.OffersRanker;
  var snapshot = JSON.parse(document.getElementById('snapshot-data').textContent);
  var results = JSON.parse(document.getElementById('results-data').textContent);
  var engine = R.createEngine(snapshot);

  var MAIN = 'H02819';
  var ACT_DELAY = 250;          // simulated network latency for activation (ms)
  var VIEW_MS = 1000;           // demo assumption: >= 50% visible for one second
  var PILLS = [['all', 'All'], ['activated', 'Activated'], ['grocery', 'Groceries'], ['dining', 'Dining'], ['travel', 'Travel'],
    ['retail', 'Retail'], ['online retail', 'Online retail'], ['fuel', 'Fuel'], ['pharmacy', 'Pharmacy'], ['entertainment', 'Entertainment']];
  var LABELS = {};
  PILLS.forEach(function (p) { if (p[0] !== 'all' && p[0] !== 'activated') LABELS[p[0]] = p[1]; });
  LABELS['home improvement'] = 'Home improvement'; LABELS.streaming = 'Streaming';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  var $ = function (id) { return document.getElementById(id); };
  var screen = $('screen');

  // ---------- state ----------
  var sim, stats, ui;
  function freshState() {
    sim = engine.newSimulation();
    stats = { rank: 0, activate: 0, seq: 0 };
    ui = {
      cid: null, token: 0, req: null, view: 'all', query: '', aQuery: '', searchOpen: false,
      unavailable: {}, pending: {}, initial: {}, latest: {}, logged: {}, covers: {}, sheet: null,
      ignorePop: 0, sheetHistory: false
    };
  }
  freshState();

  // ---------- simulated local API (counted) ----------
  function later(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  var api = {
    rank: function (cid) {
      stats.rank++;
      var id = ++stats.seq;
      return later(0).then(function () { var r = engine.rank(sim, cid); r.requestId = id; return r; });
    },
    activate: function (cid, offerId) {
      stats.activate++;
      return later(ACT_DELAY).then(function () { return engine.activate(sim, cid, offerId); });
    }
  };

  // ---------- formatting ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function parts(iso) { var p = iso.split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function shortDate(iso) { var p = parts(iso); return MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d; }
  function longDate(iso) { var p = parts(iso); return MONTHS[p.m - 1] + ' ' + p.d + ', ' + p.y; }
  function weekdayDate(iso) {
    var p = parts(iso); return DAYS[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()] + ', ' + MONTHS[p.m - 1].slice(0, 3) + ' ' + p.d + ', ' + p.y;
  }
  function money(c, dec) { return R.money(c, dec); }
  function minLine(o) { return o.minSpendCents > 0 ? 'Spend ' + money(o.minSpendCents) + ' or more by ' + shortDate(o.end) : 'Any purchase by ' + shortDate(o.end); }
  function shortTerms(o) { return R.rewardText(o) + (o.minSpendCents > 0 ? ' on ' + money(o.minSpendCents) : ' on any purchase'); }
  function fullTerms(o) { return R.rewardText(o) + (o.minSpendCents > 0 ? ' on a purchase of ' + money(o.minSpendCents) + ' or more' : ' on any purchase'); }
  function expiryFlag(days) { return days <= 0 ? 'Expires today' : days === 1 ? 'Expires tomorrow' : 'Expires in ' + days + ' days'; }
  function daysLeft(o) { return R.dayNumber(o.end) - R.dayNumber(engine.replayDate); }
  function catLabel(c) { return LABELS[c] || c; }

  var announceTimer;
  function announce(msg) {
    var el = $('announcer'); el.textContent = ''; clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { el.textContent = msg; }, 40);
  }

  // ---------- icons and merchant marks ----------
  var SV = 'fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
  var ICON = {
    search: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="2.2"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    close: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="2.2"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="2.6"><path d="M12 5v14M5 12h14"/></svg>',
    check: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="3"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="2.4" width="13" height="13"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="2" width="18" height="18"><path d="M7 17L17 7M9 7h8v8"/></svg>',
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" width="14" height="14"><path fill="currentColor" d="M12 2.5l1.9 6.1 6.1 1.9-6.1 1.9L12 18.5l-1.9-6.1-6.1-1.9 6.1-1.9z"/></svg>',
    back: '<svg viewBox="0 0 24 24" ' + SV + ' stroke-width="2.4" width="20" height="20"><path d="M15 5l-7 7 7 7"/></svg>'
  };
  var PALETTE = ['#1E2A3A', '#4A2433', '#24392E', '#5A4128', '#2E3350', '#3F2E4A', '#1D3F42', '#5C2F26', '#2B2B2E', '#3A4632'];
  var SUFFIX = /\s+(Express|Market|House|Place|Plus|One)$/;
  var logoCache = {};
  // Original monogram marks keyed by merchant_id: jewel-tone tile, serif initials, hairline inset.
  function logo(o, size) {
    var key = o.merchantId + '|' + (size || '');
    if (logoCache[key]) return logoCache[key];
    var n = parseInt(R.sha256Hex('mark|' + o.merchantId).slice(0, 8), 16);
    var color = PALETTE[n % PALETTE.length];
    var base = o.merchant.replace(SUFFIX, '').replace(/&/g, ' ');
    var words = base.split(/\s+/).filter(function (w) { return /[A-Za-z]/.test(w); });
    var mono = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 1);
    var svg = '<svg class="logo ' + (size || '') + '" viewBox="0 0 44 44" aria-hidden="true" focusable="false">' +
      '<circle cx="22" cy="22" r="22" fill="' + color + '"/>' +
      '<circle cx="22" cy="22" r="19.2" fill="none" stroke="#D8C39A" stroke-opacity=".4" stroke-width=".8"/>' +
      '<text x="22" y="' + (mono.length > 1 ? 28.5 : 29.5) + '" text-anchor="middle" font-family="Display, Georgia, serif" font-size="' + (mono.length > 1 ? 18 : 21) +
      '" font-weight="600" fill="#F6EFE2" letter-spacing=".4">' + esc(mono.toUpperCase()) + '</text></svg>';
    logoCache[key] = svg;
    return svg;
  }

  // ---------- overlays / coverage (impressions pause while anything covers the cards) ----------
  function cover(name, on) {
    if (on) ui.covers[name] = true; else delete ui.covers[name];
    if (isCovered()) disarmAll(); else rearmVisible();
  }
  function isCovered() { return Object.keys(ui.covers).length > 0; }

  // ---------- impressions ----------
  var timers = new Map();
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      e.target._vis = e.intersectionRatio >= 0.5;
      if (e.target._vis) arm(e.target); else disarm(e.target);
    });
  }, { root: screen, threshold: [0, 0.5, 1] }) : null;
  function canExpose() { return !document.hidden && !isCovered() && ui.cid && ui.view !== 'activated' && ui.req; }
  function arm(el) {
    if (!canExpose() || timers.has(el)) return;
    timers.set(el, setTimeout(function () {
      timers.delete(el);
      if (el.isConnected && el._vis && canExpose()) logView(el.dataset.tile, +el.dataset.pos, 'viewport');
    }, VIEW_MS));
  }
  function disarm(el) { if (timers.has(el)) { clearTimeout(timers.get(el)); timers.delete(el); } }
  function disarmAll() { timers.forEach(function (t) { clearTimeout(t); }); timers.clear(); }
  function rearmVisible() { document.querySelectorAll('#list .tile[data-tile]').forEach(function (el) { if (el._vis) arm(el); }); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) disarmAll(); else rearmVisible(); });

  function logView(offerId, position, via) {
    if (!ui.cid || !ui.req) return;
    var key = ui.cid + '|' + ui.req.requestId + '|' + offerId;
    if (ui.logged[key]) return;
    ui.logged[key] = true;
    engine.logImpression(sim, ui.cid, {
      offerId: offerId, position: position, requestId: ui.req.requestId, exposedAt: new Date().toISOString(), via: via
    });
    renderCounters();
  }

  // ---------- rendering: customer view ----------
  // The case data has no card numbers: last four digits are illustrative, derived from the cardholder ID.
  function cardName(cid) {
    var n = parseInt(R.sha256Hex('card|' + cid).slice(0, 8), 16) % 10000;
    return engine.card(cid).label + ' \u2022\u2022' + ('000' + n).slice(-4);
  }
  function isActivated(id) { return ui.cid && engine.status(sim, ui.cid, engine.offer(id)) === 'activated'; }

  function renderSummary() {
    if (!ui.cid) {
      $('card-name').textContent = 'No card selected';
      $('earned-amount').textContent = '—';
      return;
    }
    var card = engine.card(ui.cid), cb = engine.cashback(ui.cid);
    $('card-name').textContent = cardName(ui.cid);
    $('earned-amount').textContent = cb.complete ? money(cb.earnedCents, true) : 'Unavailable';
  }

  function renderPills() {
    var n = ui.cid ? engine.openActivations(sim, ui.cid).length : 0;
    var html = PILLS.map(function (p) {
      var label = p[0] === 'activated' ? 'Activated (' + n + ')' : p[1];
      return '<button type="button" class="pill" data-view="' + esc(p[0]) + '" aria-pressed="' + (ui.view === p[0]) + '"' + (ui.cid ? '' : ' disabled') + '>' + esc(label) + '</button>';
    }).join('');
    var pills = $('pills');
    var keep = pills.scrollLeft;
    pills.innerHTML = html;
    pills.scrollLeft = keep;
    var sel = pills.querySelector('[aria-pressed="true"]');
    if (sel) {
      var l = sel.offsetLeft, r = l + sel.offsetWidth;
      if (l < pills.scrollLeft + 12) pills.scrollLeft = Math.max(0, l - 18);
      else if (r > pills.scrollLeft + pills.clientWidth - 12) pills.scrollLeft = r - pills.clientWidth + 18;
    }
  }

  function tileHtml(r, pos) {
    var o = r.offer, id = o.id;
    var act = isActivated(id), pending = !!ui.pending[id], na = !!ui.unavailable[id];
    var d = daysLeft(o);
    var action;
    if (act) {
      action = '<button type="button" class="check" data-review="' + id + '" aria-label="Activated" aria-describedby="nm-' + id + '">' + ICON.check + '</button>';
    } else if (na) {
      action = '<span class="na">Unavailable</span>';
    } else if (pending) {
      action = '<button type="button" class="plus" data-activate="' + id + '" aria-busy="true" disabled aria-label="Activating ' + esc(o.merchant) + '"><span class="spinner" aria-hidden="true"></span></button>';
    } else {
      action = '<button type="button" class="plus" data-activate="' + id + '" aria-label="Activate ' + esc(o.merchant) + '">' + ICON.plus + '</button>';
    }
    return '<li class="tile' + (na ? ' unavailable' : '') + '" data-tile="' + id + '" data-pos="' + pos + '">' +
      '<button type="button" class="tile-main" data-open="' + id + '">' + logo(o) +
        '<span class="t-body">' +
          '<span class="t-reward">' + esc(R.rewardText(o)) + '</span>' +
          '<span class="t-name" id="nm-' + id + '">' + esc(o.merchant) + '</span>' +
          '<span class="t-terms">' + esc(minLine(o)) + '</span>' +
          (d <= R.FLAG_DAYS ? '<span class="t-flag">' + ICON.clock + expiryFlag(d) + '</span>' : '') +
          (na ? '<span class="t-unavail">This offer is no longer available.</span>' : '<span class="t-reason">' + esc(r.pitch || r.reason) + '</span>') +
        '</span>' +
      '</button><div class="tile-action">' + action + '</div></li>';
  }

  function activatedHtml(a) {
    var o = a.offer;
    return '<li class="tile" data-act="' + o.id + '">' +
      '<button type="button" class="tile-main" data-review="' + o.id + '">' + logo(o) +
        '<span class="t-body">' +
          '<span class="t-reward">' + esc(R.rewardText(o)) + '</span>' +
          '<span class="t-name" id="an-' + o.id + '">' + esc(o.merchant) + '</span>' +
          '<span class="t-terms">' + esc(shortTerms(o)) + (a.endingSoon ? '' : ' · Expires ' + shortDate(o.end)) + '</span>' +
          (a.endingSoon ? '<span class="t-flag">' + ICON.clock + expiryFlag(a.daysLeft) + '</span>' : '') +
        '</span>' +
      '</button><div class="tile-action"><span class="check" role="img" aria-label="Activated">' + ICON.check + '</span></div></li>';
  }

  function discoveryFilter() {
    if (ui.view === 'all' && !ui.query.trim()) return null;
    return { category: ui.view === 'all' ? null : ui.view, query: ui.query, labels: LABELS };
  }

  function renderList() {
    var list = $('list');
    if (io) io.disconnect();
    disarmAll();
    if (!ui.cid) {
      list.innerHTML = '<div class="empty"><h2>No cardholder selected</h2><p>' + esc(ui.lookupError || 'Enter a valid cardholder ID in Reviewer tools.') + ' No other customer’s details are shown.</p></div>';
      return;
    }
    if (!ui.req) { list.innerHTML = '<p class="list-note" role="status">Loading offers…</p>'; return; }
    if (ui.view === 'activated') {
      var all = engine.openActivations(sim, ui.cid);
      var q = ui.aQuery.trim().toLowerCase();
      var acts = q ? all.filter(function (a) { return (a.merchant + ' ' + a.category + ' ' + catLabel(a.category)).toLowerCase().indexOf(q) >= 0; }) : all;
      if (!all.length) {
        list.innerHTML = '<div class="empty"><h2>No activated offers yet</h2><p>Tap + on an offer to activate it. Then pay with your card before the offer expires.</p>' +
          '<button type="button" class="btn btn-primary" data-explore>Explore offers</button></div>';
      } else if (!acts.length) {
        list.innerHTML = '<div class="empty"><h2>No activated offers match</h2><p>Try another merchant or category.</p><button type="button" class="btn btn-ghost" data-clear-filters>Clear filters</button></div>';
      } else {
        var soon = acts.filter(function (a) { return a.endingSoon; }).length;
        list.innerHTML = '<p class="list-note">Soonest expiry first' + (soon ? ' · ' + soon + ' expire' + (soon === 1 ? 's' : '') + ' within 7 days' : '') + '</p>' +
          '<ul class="tiles" aria-label="Activated offers">' + acts.map(activatedHtml).join('') + '</ul>';
      }
      return;
    }
    var f = discoveryFilter();
    var offers = f ? engine.select(ui.cid, ui.req.candidates, f) : ui.req.offers;
    if (!offers.length) {
      list.innerHTML = f
        ? '<div class="empty"><h2>No offers match</h2><p>' + (ui.query ? 'Nothing matches “' + esc(ui.query.trim()) + '”' + (f.category ? ' in ' + esc(catLabel(f.category)) : '') + '.' : 'No ' + esc(catLabel(f.category)) + ' offers are available right now.') + '</p><button type="button" class="btn btn-ghost" data-clear-filters>Clear filters</button></div>'
        : '<div class="empty"><h2>No new offers right now</h2><p>We only show offers a merchant can fully fund. Your activated offers are still available.</p><button type="button" class="btn btn-ghost" data-view="activated">View activated offers</button></div>';
      return;
    }
    var note = '';
    if (!f && offers.length < R.MAX_OFFERS) note = '<p class="notice">Only ' + offers.length + ' offer' + (offers.length === 1 ? ' is' : 's are') + ' available right now. We only show offers a merchant can fully fund.</p>';
    if (f) note = '<p class="list-note">' + offers.length + ' match' + (offers.length === 1 ? '' : 'es') + (ui.query ? ' for “' + esc(ui.query.trim()) + '”' : '') + '</p>';
    list.innerHTML = note + '<ul class="tiles" aria-label="' + (f ? 'Matching offers' : 'Offers for you') + '">' + offers.map(function (r, i) { return tileHtml(r, i + 1); }).join('') + '</ul>';
    if (io) list.querySelectorAll('.tile[data-tile]').forEach(function (el) { io.observe(el); });
  }

  function renderSearch() {
    $('search-row').hidden = !ui.searchOpen;
    $('search-btn').setAttribute('aria-expanded', String(ui.searchOpen));
    var v = ui.view === 'activated' ? ui.aQuery : ui.query;
    if ($('search-input').value !== v) $('search-input').value = v;
    $('search-clear').hidden = !v;
    $('search-input').setAttribute('aria-label', ui.view === 'activated' ? 'Search activated offers' : 'Search offers by merchant or category');
  }

  function withFocus(fn) {
    var a = document.activeElement, sel = null;
    if (a && $('phone').contains(a)) {
      var t = a.closest('[data-tile],[data-act]');
      if (a.dataset.view) sel = '[data-view="' + a.dataset.view + '"]';
      else if (t) sel = (t.dataset.tile ? '[data-tile="' + t.dataset.tile + '"] ' : '[data-act="' + t.dataset.act + '"] ') + (a.classList.contains('tile-main') ? '.tile-main' : '.tile-action button, .tile-main');
      else if (a.id) sel = '#' + a.id;
    }
    fn();
    if (sel) { var el = document.querySelector(sel); if (el && el !== document.activeElement) el.focus({ preventScroll: true }); }
  }

  function renderCustomer() {
    withFocus(function () { renderSummary(); renderPills(); renderSearch(); renderList(); });
    renderReviewer();
  }

  // ---------- sheets ----------
  function termsMore() {
    return '<div class="terms-more">' + [['Offer details', '[Offer details to be supplied]'], ['Disclaimer', '[Disclaimer to be supplied]'], ['Third-party disclosure', '[Third-party disclosure to be supplied]']]
      .map(function (t) { return '<details><summary>' + t[0] + '</summary><p>' + t[1] + '</p></details>'; }).join('') + '</div>';
  }
  function websiteBtn(o) {
    return o.category === 'online retail' ? '<button type="button" class="btn btn-ghost btn-block" data-website="' + o.id + '">Go to website</button>' : '';
  }
  function offerSheet(o, mode) {
    var card = engine.card(ui.cid).label;
    var act = isActivated(o.id);
    var reasonRow = (ui.req && (ui.req.candidates.filter(function (c) { return c.offer.id === o.id; })[0])) ? engine.pitchFor(ui.cid, o) : '';
    if (act) {
      var just = mode === 'just';
      return '<div class="sh-status">' + '<span class="ok-dot">' + ICON.check + '</span><span id="sheet-title-status">' + (just ? 'Offer activated' : 'Activated') + '</span></div>' +
        '<div class="sh-head">' + logo(o, 'lg') + '<h2 class="sh-name" id="sheet-title">' + esc(o.merchant) + '</h2></div>' +
        '<p class="sh-reward">' + esc(R.rewardText(o)) + '</p>' +
        '<ul class="facts">' +
          '<li><span class="k">Payment card</span><span class="v">Pay with your ' + esc(card) + '</span></li>' +
          '<li><span class="k">Expiration</span><span class="v">Expires on ' + longDate(o.end) + '</span></li>' +
          '<li><span class="k">Cashback terms</span><span class="v">' + esc(fullTerms(o)) + '</span></li>' +
        '</ul>' +
        '<div class="sh-actions">' +
          '<button type="button" class="btn btn-primary btn-block" data-website="' + o.id + '">Go to website ' + ICON.arrow + '</button>' +
          (ui.view !== 'activated' ? '<button type="button" class="btn btn-ghost btn-block" data-goto-activated>View activated offers</button>' : '') +
        '</div>' + termsMore();
    }
    var na = !!ui.unavailable[o.id], pending = !!ui.pending[o.id];
    return '<div class="sh-head">' + logo(o, 'lg') + '<h2 class="sh-name" id="sheet-title">' + esc(o.merchant) + '</h2></div>' +
      '<p class="sh-reward">' + esc(R.rewardText(o)) + '</p>' +
      '<p class="sh-terms">' + (o.minSpendCents > 0 ? 'Minimum purchase ' + money(o.minSpendCents) : 'No minimum purchase') + '</p>' +
      '<p class="sh-terms">Expires on ' + longDate(o.end) + '</p>' +
      (reasonRow ? '<p class="sh-insight">' + ICON.spark + '<span>' + esc(reasonRow) + '</span></p>' : '') +
      (na ? '<p class="sh-msg" role="status">This offer is no longer available.</p>' : '') +
      '<div class="sh-actions">' +
        (na ? '' : '<button type="button" class="btn btn-primary btn-block" data-activate="' + o.id + '"' + (pending ? ' disabled aria-busy="true"' : '') + '>' + (pending ? 'Activating…' : 'Activate offer') + '</button>') +
        websiteBtn(o) +
      '</div>' + termsMore();
  }
  function cardSheet() {
    var c = engine.card(ui.cid);
    return '<h2 class="sh-h" id="sheet-title">Choose a card</h2><p class="sh-sub">Cards available for offers</p>' +
      '<button type="button" class="choice" data-choose-card aria-current="true"><span class="card-thumb" aria-hidden="true"></span><span>' + esc(cardName(ui.cid)) + '</span><span class="tick" aria-hidden="true">' + ICON.check + '</span><span class="sr-only">(selected)</span></button>';
  }
  function activitySheet() {
    var cb = engine.cashback(ui.cid);
    var head = '<h2 class="sh-h" id="sheet-title">Cashback activity</h2><p class="sh-sub">' + esc(cardName(ui.cid)) + ' · ' + shortDate(cb.from) + ' – ' + shortDate(cb.to) + ', ' + parts(cb.to).y + '</p>';
    if (!cb.complete) return head + '<div class="empty"><h2>Activity unavailable</h2><p>We couldn’t load cashback history. This doesn’t mean you earned $0.00.</p></div>';
    var row = function (it) {
      var o = engine.offer(it.offerId);
      return '<li>' + logo(o, 'sm') + '<span><strong>' + esc(it.merchant) + '</strong><br><span class="sub">Redeemed ' + shortDate(it.date) + ', ' + parts(it.date).y + '</span></span><span class="amt">' + money(it.cents, true) + '</span></li>';
    };
    var body = cb.items.length
      ? '<ul class="act-list" aria-label="Recorded cashback">' + cb.items.map(row).join('') + '</ul><p class="act-total"><span>Total cashback earned</span><span>' + money(cb.earnedCents, true) + '</span></p>'
      : '<div class="empty"><h2>$0.00 cashback earned</h2><p>No cashback was recorded for this card between ' + shortDate(cb.from) + ' and ' + shortDate(cb.to) + '. Activate an offer and pay with your card to earn cashback.</p></div>';
    if (cb.zeroItems.length) {
      body += '<h3 style="font-size:14px;margin-top:18px">Recorded with no cashback</h3><ul class="act-list">' + cb.zeroItems.map(row).join('') + '</ul>' +
        '<p class="help">These purchases were recorded as redemptions with $0.00 cashback, so they are not included in cashback earned. Contact us if you think a reward is missing.</p>';
    }
    return head + body + '<p class="help">Dates are redemption dates recorded for the offer, not the date cashback posts to your account.</p>';
  }

  function sheetHtml() {
    var s = ui.sheet;
    if (s.kind === 'offer') return offerSheet(engine.offer(s.offerId), s.mode);
    if (s.kind === 'card') return cardSheet();
    return activitySheet();
  }

  function openSheet(spec, origin) {
    ui.sheet = Object.assign({ origin: origin || null }, spec);
    $('sheet-body').innerHTML = sheetHtml();
    $('sheet-close').innerHTML = ICON.close;
    $('sheet-layer').hidden = false;
    $('sheet').style.transform = '';
    cover('sheet', true);
    if (!ui.sheetHistory) { try { history.pushState({ offersSheet: true }, ''); ui.sheetHistory = true; } catch (e) { ui.sheetHistory = false; } }
    $('sheet').focus();
  }
  function updateSheet() {
    if (!ui.sheet) return;
    var had = document.activeElement && $('sheet').contains(document.activeElement);
    $('sheet-body').innerHTML = sheetHtml();
    if (had) $('sheet').focus();
  }
  function closeSheet(after) {
    if (!ui.sheet) return;
    var s = ui.sheet;
    ui.sheet = null;
    $('sheet-layer').hidden = true;
    closeSite(true);
    cover('sheet', false);
    if (ui.sheetHistory) { ui.sheetHistory = false; ui.ignorePop++; history.back(); }
    if (after) { after(); return; }
    var target = s.origin && document.querySelector(s.origin);
    if (!target && s.offerId) target = document.querySelector('[data-tile="' + s.offerId + '"] .tile-action button, [data-act="' + s.offerId + '"] .tile-main');
    if (target) target.focus({ preventScroll: true });
  }
  window.addEventListener('popstate', function () {
    if (ui.ignorePop > 0) { ui.ignorePop--; return; }
    if (ui.sheet) { ui.sheetHistory = false; closeSheet(); }
  });

  function openSite(o) {
    var layer = $('site-layer'), card = engine.card(ui.cid).label, act = isActivated(o.id);
    layer.innerHTML = '<div class="site-bar"><button type="button" class="btn btn-ghost site-back" data-site-back>' + ICON.back + ' Back</button>' +
      '<span class="site-addr"><span class="lock" aria-hidden="true"></span>' + esc(o.merchant) + ' · website preview</span></div>' +
      '<div class="site-body">' +
        '<div class="site-hero">' + logo(o, 'xl') + '<h2 id="site-title">' + esc(o.merchant) + '</h2><p class="site-cat">' + esc(catLabel(o.category)) + '</p></div>' +
        '<div class="site-offer"><p class="so-eyebrow">' + (act ? 'Your activated offer' : 'Offer available') + '</p>' +
          '<p class="so-reward">' + esc(R.rewardText(o)) + '</p>' +
          '<p class="so-terms">' + esc(fullTerms(o)) + '</p>' +
          '<ul class="so-facts"><li>Pay with your ' + esc(card) + '</li><li>Expires on ' + longDate(o.end) + '</li></ul></div>' +
        '<p class="site-note">In the live app this step opens ' + esc(o.merchant) + '’s website so the customer can shop and redeem. This demo is offline, so no external site is opened.</p>' +
        '<button type="button" class="btn btn-primary btn-block" data-site-back>Back to offer</button>' +
      '</div>';
    layer.hidden = false;
    cover('site', true);
    layer.querySelector('[data-site-back]').focus();
  }
  function closeSite(silent) {
    var layer = $('site-layer');
    if (layer.hidden) return;
    layer.hidden = true; layer.innerHTML = '';
    cover('site', false);
    if (!silent) { var b = $('sheet').querySelector('[data-website]'); if (b) b.focus(); }
  }

  // Swipe down on the handle to dismiss.
  (function () {
    var startY = null;
    var handle = $('sheet-handle'), sheet = $('sheet');
    handle.addEventListener('pointerdown', function (e) { startY = e.clientY; handle.setPointerCapture(e.pointerId); });
    handle.addEventListener('pointermove', function (e) { if (startY != null) sheet.style.transform = 'translateY(' + Math.max(0, e.clientY - startY) + 'px)'; });
    function end(e) {
      if (startY == null) return;
      var dy = e.clientY - startY; startY = null;
      if (dy > 80) closeSheet(); else sheet.style.transform = '';
    }
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', function () { startY = null; sheet.style.transform = ''; });
  })();

  // ---------- customer actions ----------
  function loadCustomer(cid, opts) {
    closeSheet(function () {}); closeSite(true);
    var t = ++ui.token;
    ui.cid = cid; ui.req = null; ui.view = 'all'; ui.query = ''; ui.aQuery = ''; ui.searchOpen = false;
    ui.unavailable = {}; ui.pending = {}; ui.lookupError = null;
    renderCustomer();
    return api.rank(cid).then(function (r) {
      if (t !== ui.token) return;                       // a newer request or customer won
      ui.req = r; ui.latest[cid] = r;
      if (!ui.initial[cid]) ui.initial[cid] = r;
      screen.scrollTop = 0;
      renderCustomer();
      if (!(opts && opts.silent)) announce('Showing ' + r.offers.length + ' offers for cardholder ' + cid + '.');
    });
  }

  function refreshTo(view) {
    var t = ++ui.token, cid = ui.cid;
    ui.aQuery = '';
    return api.rank(cid).then(function (r) {
      if (t !== ui.token || cid !== ui.cid) return;
      ui.req = r; ui.latest[cid] = r; ui.unavailable = {}; ui.view = view;
      renderCustomer();
      announce((view === 'all' ? 'Offers refreshed. ' : catLabel(view) + ' offers. ') + 'Showing ' + (view === 'all' ? r.offers.length : 'up to five') + ' offers.');
    });
  }

  function setView(view) {
    if (!ui.cid || !ui.req || view === ui.view) return;      // same pill: zero requests
    if (view === 'activated') { ui.view = 'activated'; renderCustomer(); return; }
    if (ui.view === 'activated') { refreshTo(view); return; } // leaving Activated: one fresh request
    ui.view = view; renderCustomer();                         // local filter of the saved snapshot
  }

  function activateOffer(offerId, originSel) {
    var cid = ui.cid;
    if (!cid || ui.pending[offerId] || ui.unavailable[offerId] || isActivated(offerId)) return;
    var pos = (document.querySelector('[data-tile="' + offerId + '"]') || { dataset: {} }).dataset.pos;
    logView(offerId, pos ? +pos : null, 'interaction');
    ui.pending[offerId] = true;
    renderCustomer(); updateSheet();
    api.activate(cid, offerId).then(function (res) {
      if (cid !== ui.cid) return;   // customer switched: never render into another customer's view
      delete ui.pending[offerId];
      var o = engine.offer(offerId);
      if (res.ok) {
        renderCustomer();
        if (ui.sheet && ui.sheet.kind === 'offer' && ui.sheet.offerId === offerId) { ui.sheet.mode = 'just'; updateSheet(); }
        else openSheet({ kind: 'offer', offerId: offerId, mode: 'just' }, originSel || '[data-tile="' + offerId + '"] .tile-action button');
        announce('Offer activated. ' + R.rewardText(o) + ' at ' + o.merchant + '. Pay with your ' + engine.card(cid).label + ' by ' + longDate(o.end) + '.');
      } else {
        ui.unavailable[offerId] = true;
        renderCustomer(); updateSheet();
        announce('This offer is no longer available.');
        var t = document.querySelector('[data-tile="' + offerId + '"] .tile-main');
        if (!ui.sheet && t) t.focus({ preventScroll: true });
      }
    });
  }

  // ---------- reviewer ----------
  function renderShortcuts() {
    document.querySelectorAll('[data-cid]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.cid === ui.cid)); });
    $('showing').textContent = ui.cid ? 'Showing ' + ui.cid + ' · ' + engine.card(ui.cid).label : 'No cardholder selected';
  }

  function whyText(rows, i, ex) {
    var r = rows[i], parts2 = [];
    var spendRank = ex.categories.filter(function (c) { return c.eligibleOffers > 0; });
    if (r.group === 'seen') parts2.push('Viewed before, so it ranks after every unseen offer.');
    if (r.pass > 1) parts2.push('Pass ' + r.pass + ': every available category already had a turn.');
    else {
      var idx = spendRank.findIndex(function (c) { return c.category === r.category; });
      parts2.push(idx === 0 ? 'Highest spend among categories with an eligible offer.' : 'Next-highest spend with an eligible offer.');
      var prev = i > 0 ? rows[i - 1].categorySpendCents : Infinity;
      ex.categories.forEach(function (c) {
        if (c.eligibleOffers === 0 && c.cents > r.categorySpendCents && c.cents < prev) {
          parts2.push(catLabel(c.category) + ' has ' + money(c.cents, true) + ' of spend but no eligible offer.');
        }
      });
    }
    var sameCat = ui.initial[MAIN].candidates.filter(function (c) { return c.group === r.group && c.offer.category === r.category; }).length;
    if (sameCat > 1 && r.pass === 1) parts2.push('Won the tie order among ' + sameCat + ' eligible ' + r.category + ' offers.');
    if (i === rows.length - 1) {
      var picked = rows.map(function (x) { return x.category; });
      var nxt = spendRank.filter(function (c) { return picked.indexOf(c.category) < 0; })[0];
      if (nxt) parts2.push('Next in line: ' + catLabel(nxt.category).toLowerCase() + ' at ' + money(nxt.cents, true) + '.');
    }
    return parts2.join(' ');
  }

  function renderWhy() {
    var box = $('rv-why');
    if (ui.cid !== MAIN || !ui.initial[MAIN]) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    var init = ui.initial[MAIN], ex = engine.explain(MAIN, init), rows = init.offers;
    var openAttr = box.dataset.closed === '1' ? '' : ' open';
    var top = rows[0] && engine.offer(rows[0].offerId);
    var f = top && engine.funding(sim, top.id);
    var before = f && (f.budgetCents - f.priorCommittedCents);
    var latest = ui.latest[MAIN];
    var refreshed = latest && latest.requestId !== init.requestId
      ? '<div class="refreshed"><strong>Refreshed list · request ' + latest.requestId + '</strong><ol>' + latest.offers.map(function (r) { return '<li>' + esc(r.merchant) + ' <span class="oid">' + r.offerId + '</span></li>'; }).join('') + '</ol>' +
        '<p class="rv-sub" style="margin-top:4px">The table above still explains the initial list. Viewed offers now rank after unseen ones.</p></div>' : '';
    box.innerHTML = '<details id="why-details"' + openAttr + '><summary>Why these five?</summary>' +
      '<p class="rv-sub">Initial list · request ' + init.requestId + ' · ' + ex.unseen + ' unseen and ' + ex.seen + ' previously viewed offers available. Unseen first; one merchant per category per pass; 30-day category spend sets the order; a fixed shuffle (SHA-256) breaks ties. Reward size does not affect rank.</p>' +
      '<table class="why-table"><caption class="sr-only">Initial five offers for H02819</caption><thead><tr><th>#</th><th>Initial offer</th><th class="num">Spend, 30 days</th><th>Why this position</th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        return '<tr><td>' + r.rank + '</td><td><button type="button" class="row-btn" data-highlight="' + r.offerId + '">' + esc(r.merchant) + '</button><br><span class="oid">' + r.offerId + '</span></td>' +
          '<td class="num">' + esc(catLabel(r.category)) + '<br>' + money(r.categorySpendCents, true) + '</td><td>' + esc(whyText(rows, i, ex)) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      (f ? '<div class="fund" aria-label="' + esc(top.merchant) + ' funding"><strong>' + esc(top.merchant) + ' funding (simulated reserved capacity)</strong>' +
        '<div class="row"><span>Budget</span><span>' + money(f.budgetCents, true) + '</span></div>' +
        '<div class="row"><span>Prior commitments ' + f.priorCommitments + ' × ' + money(f.rewardCents, true) + '</span><span>−' + money(f.priorCommittedCents, true) + '</span></div>' +
        '<div class="row"><span>Before activation</span><span>' + money(before, true) + ' · ' + Math.floor(before / f.rewardCents) + ' slots</span></div>' +
        '<div class="row"><span>Now (' + f.simulatedCommitments + ' simulated)</span><span id="fund-now">' + money(f.availableCents, true) + ' · ' + f.slots + ' slots</span></div>' +
        '<p class="rv-sub" style="margin:6px 0 0">Reserved capacity only. Activation earns no cashback until a qualifying purchase is recorded.</p></div>' : '') +
      refreshed + '</details>';
  }

  function exampleNote(cid) {
    var e = results.examples[cid];
    if (cid === MAIN) {
      return '<span class="tag">Presenter notes · 90 s</span><ol style="margin:0;padding-left:18px;font-size:13px;display:grid;gap:3px">' +
        '<li>Explain and view the five offers (scroll through all five).</li><li>Tap + on Atlas Sport Plus, then Done. The green check stays in place.</li>' +
        '<li>Open Activated (2), open Atlas, close it. Earned stays $20.00.</li><li>Tap All. One refresh; Lumen Beauty leads.</li></ol>' +
        '<p class="mini"><span class="tag">Selected historical match</span><br>Both lists included Atlas Sport Plus. A ' + money(e.purchase.amountCents, true) + ' purchase on ' + shortDate(e.purchase.date) + ' exceeded ' + money(e.minSpendCents) + '. This customer had prior offer activity and is outside the 400-person comparison.</p>';
    }
    if (!e) return '';
    var names = function (ids, hl) { return '<ol>' + ids.map(function (id) { return '<li' + (id === hl ? ' class="hl"' : '') + '>' + esc(engine.offer(id).merchant) + '</li>'; }).join('') + '</ol>'; };
    var lists = '<div class="note-lists"><div><h3>V1 (this customer)</h3>' + names(e.v1, e.offerId) + '</div><div><h3>Generic benchmark</h3>' + names(e.generic, e.offerId) + '</div></div>';
    var overlap = '<p class="rv-sub" style="margin-top:8px">A later qualifying purchase shows purchase overlap only. It cannot show the offer caused a sale, an activation or a payout.</p>';
    if (cid === 'H00561') {
      return '<span class="tag">Selected historical match · Personalization</span><p class="mini">V1 puts <strong>' + esc(e.merchant) + '</strong> at #' + e.v1Rank + '. The generic list omitted it. Later, the customer spent <strong>' + money(e.purchase.amountCents, true) + '</strong> there on ' + shortDate(e.purchase.date) + ' against the ' + money(e.minSpendCents) + ' minimum.</p>' + lists + overlap;
    }
    if (cid === 'H01899') {
      return '<span class="tag">Selected historical miss · Missed opportunity</span><p class="mini">V1 missed <strong>' + esc(e.merchant) + '</strong>; generic ranked it #' + e.genericRank + '. A ' + money(e.purchase.amountCents, true) + ' purchase on ' + shortDate(e.purchase.date) + ' met the ' + money(e.minSpendCents) + ' minimum. ' +
        'Travel spend of ' + money(e.travelOutsideLookback.amountCents, true) + ' on ' + shortDate(e.travelOutsideLookback.date) + ' fell outside the 30-day lookback (' + shortDate(results.lookback[0]) + ' – ' + shortDate(results.lookback[1]) + '). ' +
        'A 60-day check puts ' + esc(e.merchant) + ' first and displaces ' + esc(e.sixtyDayDisplaced.map(function (d) { return d.merchant; }).join(', ')) + '.</p>' +
        '<p class="mini">Trade-off: a longer lookback recovers infrequent categories like travel but gives more weight to older behavior. Frequency within 30 days cannot recover an older transaction. No offer was shown and no reward was owed.</p>' + lists + overlap;
    }
    if (cid === 'H00763') {
      return '<span class="tag">Selected historical match · Travel</span><p class="mini"><strong>' + esc(e.merchant) + '</strong> moved from #' + e.genericRank + ' in generic to #' + e.v1Rank + ' in V1. The ' + money(e.purchase.amountCents, true) + ' purchase on ' + shortDate(e.purchase.date) + ' met the ' + money(e.minSpendCents) + ' minimum before expiry on ' + shortDate(e.expires) + '.</p>' + lists + overlap;
    }
    return '';
  }
  function renderNote() {
    var box = $('rv-note');
    var html = ui.cid ? exampleNote(ui.cid) : '';
    if (!html && ui.cid) html = '<p class="mini">Customer view shows the normal one-line reasons. The placement breakdown is shown only for ' + MAIN + '. See How we judge V1 for the evaluation summary.</p>';
    box.hidden = !html; box.innerHTML = html;
  }
  function renderCounters() {
    var box = $('rv-counters');
    if (!ui.cid) { box.innerHTML = '<p class="mini">No cardholder selected.</p>'; return; }
    var init = ui.initial[ui.cid];
    var seen = (sim.customers[ui.cid] && sim.customers[ui.cid].seen) || {};
    var viewed = init ? init.offers.filter(function (r) { return seen[r.offerId]; }).length : 0;
    box.innerHTML = '<h2 class="rv-h">Reviewer counters</h2><dl class="counter-grid">' +
      '<dt>Ranking requests</dt><dd id="c-rank">' + stats.rank + '</dd>' +
      '<dt>Activation requests</dt><dd id="c-act">' + stats.activate + '</dd>' +
      '<dt>First list viewed</dt><dd id="c-viewed">' + viewed + ' of ' + (init ? init.offers.length : 0) + '</dd>' +
      '<dt>Impressions logged</dt><dd id="c-imp">' + sim.impressions.filter(function (i) { return i.cardholderId === ui.cid; }).length + '</dd>' +
      '</dl><button type="button" class="btn btn-ghost" id="simulate-view"' + (ui.req && ui.view !== 'activated' ? '' : ' disabled') + '>Simulate viewing all five</button>' +
      '<p class="rv-sub" style="margin-top:6px">A view is logged when half a tile is visible for one second, or on a tap (demo assumption).</p>';
  }
  function renderReviewer() { renderShortcuts(); renderWhy(); renderNote(); renderCounters(); }

  // ---------- judge panel ----------
  function renderJudge() {
    var r = results, e = r.examples;
    var pct = function (x) { return x.toFixed(2) + '%'; };
    var c = function (x) { return money(x, true); };
    $('judge-dialog').innerHTML =
      '<button type="button" class="sheet-close" data-close-judge aria-label="Close How we judge V1">' + ICON.close + '</button>' +
      '<h2 id="judge-title">How we judge V1</h2>' +
      '<h3>Historical results</h3>' +
      '<p class="lead">V1 matched <strong>' + r.v1.matched + ' of ' + r.cohort + '</strong> (' + pct(r.v1.rate) + ') versus <strong>' + r.generic.matched + '</strong> (' + pct(r.generic.rate) + ') for the generic benchmark. A ' + r.diffPoints.toFixed(2) + ' percentage point difference leaves the value of personalization open. The live experiment decides.</p>' +
      '<div class="tiles2"><div class="stat"><div class="n">' + pct(r.v1.rate) + '</div><div class="l">V1 · ' + r.v1.matched + ' of ' + r.cohort + '</div></div>' +
        '<div class="stat"><div class="n">' + pct(r.generic.rate) + '</div><div class="l">Generic benchmark · ' + r.generic.matched + ' of ' + r.cohort + '</div></div>' +
        '<div class="stat"><div class="n">+' + r.diffPoints.toFixed(2) + ' pp</div><div class="l">V1 minus benchmark</div></div></div>' +
      '<details><summary>How the offline check works</summary>' +
        '<p>Both orderings ran for the same ' + r.cohort + ' cardholders with no recorded impressions in the full event file, at the start of ' + longDate(r.replayDate) + '. The generic benchmark orders categories by spend across all 4,000 cards over the identical lookback (' + shortDate(r.lookback[0]) + ' – ' + shortDate(r.lookback[1]) + '); everything else is fixed. The bank’s actual ordering is unknown.</p>' +
        '<p>A person counts once if a single transaction at a recommended merchant met the minimum spend from ' + shortDate(r.replayDate) + ' through the earlier of expiry or ' + shortDate(r.evalEnd) + ', inclusive. This measures purchase overlap. It cannot establish that an offer caused a sale, an activation or a payout. Later purchases are never used to rank.</p>' +
        '<table><thead><tr><th>Both lists matched</th><th>V1 alone</th><th>Generic alone</th><th>Neither</th></tr></thead><tbody><tr><td class="num">' + r.overlap.both + '</td><td class="num">' + r.overlap.v1Only + '</td><td class="num">' + r.overlap.genericOnly + '</td><td class="num">' + r.overlap.neither + '</td></tr></tbody></table>' +
        '<p style="margin-top:8px">Coverage at the frozen snapshot: ' + r.coverage.fiveDistinctEligible.toLocaleString('en-US') + ' of ' + r.coverage.cardholders.toLocaleString('en-US') + ' IDs receive five distinct eligible merchants. Displaying lists creates no commitments.</p></details>' +
      '<details><summary>Selected historical matches and misses</summary>' +
        '<div class="case"><span class="tag">Match · H02819</span><p>Both lists included ' + esc(e.H02819.merchant) + '. The ' + shortDate(e.H02819.purchase.date) + ' purchase of ' + c(e.H02819.purchase.amountCents) + ' exceeded ' + money(e.H02819.minSpendCents) + '. This walkthrough customer had previous offer activity and is outside the 400-person comparison.</p></div>' +
        '<div class="case"><span class="tag">Match · H00763</span><p>' + esc(e.H00763.merchant) + ' moved from #' + e.H00763.genericRank + ' in generic to #' + e.H00763.v1Rank + ' in V1. The ' + c(e.H00763.purchase.amountCents) + ' purchase on ' + shortDate(e.H00763.purchase.date) + ' met the ' + money(e.H00763.minSpendCents) + ' minimum before expiry on ' + shortDate(e.H00763.expires) + '.</p></div>' +
        '<div class="case"><span class="tag">Match · H00561</span><p>V1 included ' + esc(e.H00561.merchant) + ' at #' + e.H00561.v1Rank + ' and generic missed it. The customer spent ' + c(e.H00561.purchase.amountCents) + ' on ' + shortDate(e.H00561.purchase.date) + ' against a ' + money(e.H00561.minSpendCents) + ' minimum.</p></div>' +
        '<div class="case"><span class="tag">Miss · H01899</span><p>V1 missed ' + esc(e.H01899.merchant) + '. Generic included it #' + e.H01899.genericRank + '. A ' + c(e.H01899.purchase.amountCents) + ' purchase on ' + shortDate(e.H01899.purchase.date) + ' met the ' + money(e.H01899.minSpendCents) + ' minimum. Travel spend of ' + c(e.H01899.travelOutsideLookback.amountCents) + ' on ' + shortDate(e.H01899.travelOutsideLookback.date) + ' fell outside the lookback. A 60-day check puts ' + esc(e.H01899.merchant) + ' first and displaces ' + esc(e.H01899.sixtyDayDisplaced.map(function (d) { return d.merchant; }).join(', ')) + '. Frequency within 30 days cannot recover an older transaction. No offer was shown or reward owed.</p></div>' +
      '</details>' +
      '<h3>Live experiment</h3>' +
      '<p class="lead">Question: does V1 generate additional value over today’s ordering? This is a proposed experiment; no live results exist.</p>' +
      '<table><thead><tr><th>Group</th><th>Experience</th><th>Decision</th></tr></thead><tbody>' +
        '<tr><td>A</td><td>No new offers</td><td>Estimate program value by comparing B or C with A.</td></tr>' +
        '<tr><td>B</td><td>The bank’s current ordering</td><td>Live baseline for ranking. The generic offline list is only a benchmark.</td></tr>' +
        '<tr><td>C</td><td>Personalized V1</td><td>Compare C with B to isolate the additional value of personalization.</td></tr></tbody></table>' +
      '<details><summary>Assignment and fairness</summary><ul>' +
        '<li>Randomly assign eligible cardholders before their first impression. Keep assignment fixed across devices.</li>' +
        '<li>Balance prior spend and card tier. Honor existing activations in every group.</li>' +
        '<li>Give B and C equivalent inventory, audience rules, terms, placements and funding per person.</li>' +
        '<li>Split each campaign’s budget in proportion to group size so one arm cannot deplete the other’s funds.</li>' +
        '<li>Hold reminders and other product changes constant.</li></ul></details>' +
      '<h3>Rollout criteria and guardrails</h3>' +
      '<p class="decision">“Adopt V1 if customers spend meaningfully more on the card, the bank earns more after costs and customers and merchants remain protected.”</p>' +
      '<details><summary>How we measure it</summary><ul>' +
        '<li><strong>North Star.</strong> Average total card spend across all merchants over 60 days per assigned cardholder, C versus B. Adjust for prior spend; include nonusers and zero spenders. Set the minimum worthwhile lift and sample size in advance. The estimate must meet that threshold with its 95% confidence interval above zero.</li>' +
        '<li><strong>Bank contribution.</strong> Positive gain per assigned cardholder: 12.5% of the difference in cashback paid plus 1.5% of the difference in card spend, minus incremental operating and rollout costs. C minus B throughout.</li>' +
        '<li><strong>Customer and merchant value.</strong> Protect cashback paid per assigned customer and merchant iROAS against agreed thresholds. For each offer arm, divide incremental sales at participating merchants versus A by cashback plus fees, per assigned customer. Check for disproportionate losses across segments.</li>' +
        '<li><strong>Leading indicators.</strong> Activations and qualifying redemptions per impression over comparable windows; paid redemptions tracked separately. Engagement alone cannot establish incremental spend.</li>' +
        '<li><strong>Hard guardrails.</strong> Zero unfunded qualifying redemptions, 100% of rewards due paid in full by the promised date, and zero cross-customer exposure. Payment timing requires bank credit data. Pause affected campaigns on funding or payout failures; immediately stop any flow showing another customer’s data.</li>' +
        '<li><strong>Decision timing.</strong> Review assignment, exposure and funding daily. Check data quality at day 30. Decide after the 60-day window and reward settlement. Keep the current ordering if the criteria are unmet. Evaluate program expansion separately against A.</li>' +
      '</ul></details>';
  }
  var judgeOrigin = null;
  function openJudge() {
    judgeOrigin = document.activeElement;
    closeDrawer(true);
    $('judge').hidden = false; cover('judge', true);
    $('judge-dialog').scrollTop = 0;
    $('judge-dialog').focus();
  }
  function closeJudge() {
    if ($('judge').hidden) return;
    $('judge').hidden = true; cover('judge', false);
    var t = judgeOrigin && judgeOrigin.isConnected && judgeOrigin.offsetParent !== null ? judgeOrigin : ($('judge-btn').offsetParent ? $('judge-btn') : $('drawer-toggle'));
    if (t) t.focus({ preventScroll: true });
  }

  // ---------- mobile drawer ----------
  function isMobile() { return window.matchMedia('(max-width: 820px)').matches; }
  function openDrawer() {
    $('reviewer').classList.add('open'); $('drawer-toggle').setAttribute('aria-expanded', 'true');
    cover('drawer', true); $('drawer-close').focus();
  }
  function closeDrawer(silent) {
    if (!$('reviewer').classList.contains('open')) return;
    $('reviewer').classList.remove('open'); $('drawer-toggle').setAttribute('aria-expanded', 'false');
    cover('drawer', false); if (!silent) $('drawer-toggle').focus();
  }

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button, [data-close-judge], #backdrop');
    if (!b) return;
    var d = b.dataset || {};
    if (b.id === 'backdrop') { closeSheet(); return; }
    if (d.closeJudge !== undefined) { closeJudge(); return; }
    if (d.activate) { activateOffer(d.activate, ui.sheet ? null : '[data-tile="' + d.activate + '"] .tile-action button'); return; }
    if (d.open) {
      var o = engine.offer(d.open);
      logView(d.open, +(b.closest('[data-tile]').dataset.pos), 'interaction');
      openSheet({ kind: 'offer', offerId: d.open, mode: isActivated(d.open) ? 'review' : 'details' }, '[data-tile="' + d.open + '"] .tile-main');
      return;
    }
    if (d.review) {
      var orig = b.classList.contains('check') ? '[data-tile="' + d.review + '"] .check' : '[data-act="' + d.review + '"] .tile-main';
      openSheet({ kind: 'offer', offerId: d.review, mode: 'review' }, orig); return;
    }
    if (d.sheetDone !== undefined) { closeSheet(); return; }
    if (d.gotoActivated !== undefined) { closeSheet(function () { setView('activated'); var p = document.querySelector('[data-view="activated"]'); if (p) p.focus(); }); return; }
    if (d.website) { openSite(engine.offer(d.website)); return; }
    if (d.siteBack !== undefined) { closeSite(); return; }
    if (d.chooseCard !== undefined) { closeSheet(); return; }
    if (d.view) { setView(d.view); return; }
    if (d.explore !== undefined) { refreshTo('all'); return; }
    if (d.clearFilters !== undefined) {
      if (ui.view === 'activated') ui.aQuery = ''; else { ui.query = ''; ui.view = 'all'; }
      renderCustomer(); return;
    }
    if (d.cid) { closeDrawer(true); $('cid').value = ''; clearLookupError(); loadCustomer(d.cid); return; }
    if (d.highlight) {
      document.querySelectorAll('.tile.highlight').forEach(function (t) { t.classList.remove('highlight'); });
      var tile = document.querySelector('[data-tile="' + d.highlight + '"]');
      if (tile) { tile.classList.add('highlight'); setTimeout(function () { tile.classList.remove('highlight'); }, 2500); }
      announce(tile ? 'Highlighted ' + engine.offer(d.highlight).merchant + ' in the customer view.' : engine.offer(d.highlight).merchant + ' is not in the current list.');
      return;
    }
    switch (b.id) {
      case 'search-btn':
        if (!ui.cid) return;
        ui.searchOpen = true; renderSearch(); $('search-input').focus(); return;
      case 'search-clear':
        if (ui.view === 'activated') ui.aQuery = ''; else ui.query = '';
        renderCustomer(); $('search-input').focus(); return;
      case 'search-cancel':
        ui.searchOpen = false;
        if (ui.view === 'activated') ui.aQuery = ''; else ui.query = '';
        renderCustomer(); $('search-btn').focus(); return;
      case 'card-btn': if (ui.cid) openSheet({ kind: 'card' }, '#card-btn'); return;
      case 'activity-btn': if (ui.cid) openSheet({ kind: 'activity' }, '#activity-btn'); return;
      case 'sheet-close': closeSheet(); return;
      case 'judge-btn': openJudge(); return;
      case 'reset': resetDemo(); return;
      case 'simulate-view':
        if (ui.req) ui.req.offers.forEach(function (r) { logView(r.offerId, r.rank, 'reviewer'); });
        announce('Logged views for the five displayed offers.');
        return;
      case 'drawer-toggle': openDrawer(); return;
      case 'drawer-close': closeDrawer(); return;
    }
  });

  $('search-input').addEventListener('input', function (e) {
    if (ui.view === 'activated') ui.aQuery = e.target.value; else ui.query = e.target.value;
    renderSummary(); renderPills(); renderList(); $('search-clear').hidden = !e.target.value;
  });

  document.addEventListener('toggle', function (e) {
    if (e.target.id === 'why-details') $('rv-why').dataset.closed = e.target.open ? '0' : '1';
  }, true);

  function clearLookupError() { $('cid').removeAttribute('aria-invalid'); $('cid-error').textContent = ''; }
  $('lookup').addEventListener('submit', function (e) {
    e.preventDefault();
    var res = engine.normalizeId($('cid').value);
    if (!res.ok) {
      ++ui.token; closeSheet(function () {});
      ui.cid = null; ui.req = null; ui.lookupError = res.error;
      $('cid').setAttribute('aria-invalid', 'true'); $('cid-error').textContent = res.error;
      renderCustomer();
      return;
    }
    clearLookupError();
    $('cid').value = res.id;
    closeDrawer(true);
    loadCustomer(res.id);
  });

  function trap(container, e) {
    var f = Array.prototype.filter.call(container.querySelectorAll('button, [href], input, summary, [tabindex]:not([tabindex="-1"])'), function (el) { return !el.disabled && el.offsetParent !== null; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === container)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!$('site-layer').hidden) { closeSite(); e.preventDefault(); return; }
      if (ui.sheet) { closeSheet(); e.preventDefault(); return; }
      if (!$('judge').hidden) { closeJudge(); e.preventDefault(); return; }
      if ($('reviewer').classList.contains('open')) { closeDrawer(); e.preventDefault(); return; }
      if (ui.searchOpen && document.activeElement === $('search-input')) { $('search-cancel').click(); e.preventDefault(); }
      return;
    }
    if (e.key === 'Tab') {
      if (!$('site-layer').hidden) trap($('site-layer'), e);
      else if (ui.sheet) trap($('sheet'), e);
      else if (!$('judge').hidden) trap($('judge-dialog'), e);
      else if ($('reviewer').classList.contains('open') && isMobile()) trap($('reviewer'), e);
    }
  });

  function resetDemo() {
    closeSheet(function () {}); closeSite(true); closeJudge(); closeDrawer(true);
    freshState();
    $('cid').value = ''; clearLookupError();
    var why = $('rv-why'); delete why.dataset.closed;
    return loadCustomer(MAIN, { silent: true }).then(function () { announce('Demo reset. All simulated activity cleared. Showing ' + MAIN + '.'); });
  }

  // ---------- boot ----------
  (function () { var w = weekdayDate(engine.replayDate), i = w.indexOf(', '); $('replay-date').innerHTML = '<span class="wd">' + esc(w.slice(0, i + 2)) + '</span>' + esc(w.slice(i + 2)); })();
  $('replay-date').setAttribute('datetime', engine.replayDate);
  $('search-btn').innerHTML = ICON.search;
  $('drawer-close').innerHTML = ICON.close;
  if (isMobile()) $('rv-why').dataset.closed = '0';
  renderJudge();
  loadCustomer(MAIN, { silent: true });

  // Read-only hooks for the automated tests.
  window.__offers = {
    engine: engine, sim: function () { return sim; }, stats: function () { return stats; }, ui: function () { return ui; },
    setViewMs: function (ms) { VIEW_MS = ms; }
  };
})();
