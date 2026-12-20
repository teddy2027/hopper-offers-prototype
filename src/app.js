/* Hopper Offers prototype UI. All decisions come from HopperRanker (src/ranker.js). */
(function () {
  'use strict';

  var R = window.HopperRanker;
  var snapshot = JSON.parse(document.getElementById('snapshot-data').textContent);
  var results = JSON.parse(document.getElementById('results-data').textContent);
  var engine = R.createEngine(snapshot);

  var DEFAULT_ID = 'H00454';
  var EXAMPLES = [
    { id: 'H00454' }, { id: 'H00143' }, { id: 'H03417' }, { id: 'H00408' },
    { id: 'H00763', tag: 'failure case' }
  ];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var narrow = window.matchMedia && window.matchMedia('(max-width: 980px)').matches;

  var sim, ui;
  function freshState() {
    sim = engine.newSimulation();
    ui = {
      cid: DEFAULT_ID, invalid: null, tab: 'discover', view: 'offers',
      reviewOpen: !narrow, visits: {}, busy: false, arrivals: {}
    };
  }
  freshState();

  // ---------- helpers ----------
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function parseIso(iso) { var p = iso.split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function shortDate(iso) { var p = parseIso(iso); return MONTHS[p.m - 1] + ' ' + p.d; }
  function longDate(iso) {
    var p = parseIso(iso), wd = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    return DAYS[wd] + ', ' + MONTHS[p.m - 1] + ' ' + p.d + ', ' + p.y;
  }
  function money(c) { return R.formatDollars(c); }
  function endsIn(days) {
    if (days === 0) return 'Ends today';
    if (days === 1) return 'Ends tomorrow';
    return 'Ends in ' + days + ' days';
  }
  function minSpendText(o) {
    return o.minSpendCents > 0 ? 'On a purchase of ' + money(o.minSpendCents) + '+' : 'On any purchase';
  }
  var announceTimer;
  function announce(msg) {
    var el = $('announcer');
    el.textContent = '';
    clearTimeout(announceTimer);
    announceTimer = setTimeout(function () { el.textContent = msg; }, 30);
  }

  // ---------- icons ----------
  var S = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  function svg(inner, extra) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" ' + S + (extra || '') + '>' + inner + '</svg>'; }
  var CAT = {
    'grocery': ['#e6f4ea', '#1d6b3a', '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 11.2a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.4-1.1L21 7H6"/>'],
    'dining': ['#fdeee6', '#a8431b', '<path d="M7 2v20M4 2v5a3 3 0 0 0 6 0V2"/><path d="M18 22V2c-2.3 1.2-3.6 3.8-3.6 7v5H18"/>'],
    'fuel': ['#fff4d6', '#7a5300', '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3"/>'],
    'retail': ['#efe9fb', '#5b3aa3', '<path d="M5 8h14l-1 13H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>'],
    'online retail': ['#e6f0fb', '#1f5596', '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8M12 13v8"/>'],
    'travel': ['#e3f5f7', '#11697a', '<path d="M21 15.5v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0v5l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>'],
    'entertainment': ['#fbe8f1', '#9b2463', '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M14 7.5v1.5M14 11v2M14 15v1.5"/>'],
    'pharmacy': ['#e9f6f1', '#17705a', '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-45 12 12)"/><path d="M9.5 9.5l5 5"/>'],
    'home improvement': ['#f2efe8', '#6a5432', '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>'],
    'streaming': ['#ecebf8', '#433b9c', '<rect x="2.5" y="4.5" width="19" height="13" rx="2"/><path d="M10 8.5v5l4-2.5z"/><path d="M8 21h8"/>']
  };
  var CAT_NAME = {
    'grocery': 'Grocery', 'dining': 'Dining', 'fuel': 'Fuel', 'retail': 'Retail', 'online retail': 'Online shopping',
    'travel': 'Travel', 'entertainment': 'Entertainment', 'pharmacy': 'Pharmacy', 'home improvement': 'Home improvement', 'streaming': 'Streaming'
  };
  function merchantIcon(o) {
    var c = CAT[o.category] || ['#eef1f7', '#33415c', '<circle cx="12" cy="12" r="8"/>'];
    return '<div class="m-icon" style="background:' + c[0] + ';color:' + c[1] + '" role="img" aria-label="' + esc(CAT_NAME[o.category] || o.category) + '">' + svg(c[2]) + '</div>';
  }
  var ICON_INFO = svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>');
  var ICON_PLUS = svg('<path d="M12 5v14M5 12h14"/>', ' stroke-width="2.6"');
  var ICON_CHECK = svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', ' stroke-width="3"');

  // ---------- rendering: customer ----------
  function currentView() { return engine.recommend(sim, ui.cid); }

  function offerCard(r) {
    var o = r.offer;
    var label = R.rewardLabel(o);
    var arrived = ui.arrivals[o.id] ? ' arrived' : '';
    return '<li class="offer' + arrived + '" data-offer="' + esc(o.id) + '">' +
      merchantIcon(o) +
      '<div class="offer-main">' +
        '<h3 class="merchant">' + esc(o.merchant) + '</h3>' +
        '<p class="cashback">' + esc(label) + ' <span>cash back</span></p>' +
        '<p class="terms">' + esc(minSpendText(o)) + '<span class="sep" aria-hidden="true">·</span>' +
          (r.endingSoon ? '<span class="tag tag-soon">' + endsIn(r.daysLeft) + '</span>' : 'Expires ' + shortDate(o.end)) + '</p>' +
      '</div>' +
      '<p class="reason">' + ICON_INFO + '<span class="reason-text">' + esc(r.reason) + '</span></p>' +
      '<button type="button" class="plus" data-activate="' + esc(o.id) + '" aria-label="Activate ' + esc(label) + ' cash back at ' + esc(o.merchant) + '">' + ICON_PLUS + '</button>' +
    '</li>';
  }

  function activatedCard(a) {
    var o = a.offer;
    var label = R.rewardLabel(o);
    return '<li class="offer" data-activated="' + esc(o.id) + '">' +
      merchantIcon(o) +
      '<div class="offer-main">' +
        '<h3 class="merchant">' + esc(o.merchant) + '</h3>' +
        '<p class="cashback">' + esc(label) + ' <span>cash back</span></p>' +
        '<p class="terms">' + esc(minSpendText(o)) + '<span class="sep" aria-hidden="true">·</span>Expires ' + shortDate(o.end) + '</p>' +
        '<div class="status-row"><span class="tag tag-on"><span class="check">' + ICON_CHECK + '</span>Activated</span>' +
          (a.endingSoon ? '<span class="tag tag-soon">' + endsIn(a.daysLeft) + '</span>' : '') + '</div>' +
        '<p class="how">Pay with your Hopper card at ' + esc(o.merchant) + ' by ' + shortDate(o.end) +
          '. Cash back is credited after a qualifying purchase.</p>' +
      '</div>' +
    '</li>';
  }

  function renderDiscover(v) {
    var p = $('panel-discover');
    if (ui.invalid) {
      p.innerHTML = '<div class="empty"><div class="empty-icon">' + ICON_INFO + '</div>' +
        '<h2>No cardholder selected</h2><p>' + esc(ui.invalid.error) + ' No other cardholder is shown in its place.</p></div>';
      return;
    }
    var n = v.offers.length;
    var html = '<div class="list-head"><h2 id="discover-heading" tabindex="-1">' +
      (n ? 'Offers for you' : 'Offers for you') + '</h2>' +
      '<button type="button" class="link-btn" id="refresh">Refresh</button></div>';
    if (n === 0) {
      html += '<div class="empty"><div class="empty-icon">' + ICON_CHECK.replace('stroke-width="3"', 'stroke-width="2"') + '</div>' +
        '<h3>You’re all caught up</h3><p>There are no new offers we can fully fund for you right now. ' +
        (v.activated.length ? 'Your activated offers are still ready to use.' : 'Check back later.') + '</p>' +
        (v.activated.length ? '<button type="button" class="btn btn-ghost" data-goto="activated">View activated offers</button>' : '') + '</div>';
    } else {
      if (n < R.MAX_OFFERS) {
        html += '<p class="notice" id="limited"><strong>Only ' + n + ' offer' + (n === 1 ? '' : 's') + ' available right now.</strong> ' +
          'We only show offers a merchant can fully fund, one per merchant.</p>';
      } else {
        html += '<p class="list-intro">Tap + to activate, then pay with your Hopper card. Cash back is credited after a qualifying purchase.</p>';
      }
      html += '<ul class="offer-list" aria-labelledby="discover-heading">' + v.offers.map(offerCard).join('') + '</ul>';
    }
    p.innerHTML = html;
  }

  function renderActivated(v) {
    var p = $('panel-activated');
    var list = ui.invalid ? [] : v.activated;
    var c = $('activated-count');
    c.textContent = String(list.length);
    $('tab-activated').setAttribute('aria-label', 'Activated, ' + list.length + ' offer' + (list.length === 1 ? '' : 's'));
    if (ui.invalid) { p.innerHTML = '<div class="empty"><h2>No cardholder selected</h2><p>' + esc(ui.invalid.error) + '</p></div>'; return; }
    if (!list.length) {
      p.innerHTML = '<div class="empty"><div class="empty-icon">' + ICON_PLUS + '</div><h2>No activated offers yet</h2>' +
        '<p>Tap + on an offer to activate it. It will appear here with its expiry date.</p>' +
        '<button type="button" class="btn btn-ghost" data-goto="discover">Browse offers</button></div>';
      return;
    }
    var soon = list.filter(function (a) { return a.endingSoon; }).length;
    p.innerHTML = '<div class="list-head"><h2 id="activated-heading" tabindex="-1">Activated offers</h2></div>' +
      '<p class="list-intro">Soonest expiry first.' + (soon ? ' ' + soon + ' end' + (soon === 1 ? 's' : '') + ' within 7 days.' : '') + '</p>' +
      '<ul class="offer-list activated" aria-labelledby="activated-heading">' + list.map(activatedCard).join('') + '</ul>';
  }

  function setTab(tab, focus) {
    ui.tab = tab;
    var d = tab === 'discover';
    $('tab-discover').setAttribute('aria-selected', String(d));
    $('tab-activated').setAttribute('aria-selected', String(!d));
    $('tab-discover').tabIndex = d ? 0 : -1;
    $('tab-activated').tabIndex = d ? -1 : 0;
    $('panel-discover').hidden = !d;
    $('panel-activated').hidden = d;
    if (focus === 'tab') $(d ? 'tab-discover' : 'tab-activated').focus();
    if (focus === 'panel') {
      var h = $(d ? 'discover-heading' : 'activated-heading');
      (h || $(d ? 'panel-discover' : 'panel-activated')).focus();
    }
  }

  // ---------- rendering: reviewer panel ----------
  function renderReview(v) {
    var body = $('review-body');
    body.hidden = !ui.reviewOpen;
    $('review-toggle').textContent = ui.reviewOpen ? 'Hide' : 'Show';
    $('review-toggle').setAttribute('aria-expanded', String(ui.reviewOpen));
    $('stage').classList.toggle('review-collapsed', !ui.reviewOpen);
    if (!ui.reviewOpen) return;
    if (ui.invalid) {
      body.innerHTML = '<p class="who">No cardholder selected. Enter a valid ID or pick a quick example.</p>';
      return;
    }
    var g = engine.recommend(sim, ui.cid, { mode: 'generic' });
    var ex = v.exclusions, c = v.counts;
    var visit = (ui.visits[ui.cid] || 0) + 1;
    var maxSpend = Math.max.apply(null, v.offers.map(function (r) { return r.categorySpendCents; }).concat([1]));

    var rows = v.offers.map(function (r) {
      var o = r.offer, slots = Math.floor(r.availableCents / (o.value * 100));
      var pct = Math.round(100 * r.categorySpendCents / maxSpend);
      return '<tr><td class="num">' + r.rank + '</td>' +
        '<td><span class="oid">' + esc(o.id) + '</span> ' + esc(o.merchant) + '<br><span class="small-note">' + esc(CAT_NAME[o.category]) + ' · ' + esc(R.rewardLabel(o)) + ' on ' + money(o.minSpendCents) + '+</span></td>' +
        '<td class="num">' + money(r.categorySpendCents) + '<div class="bar-mini" aria-hidden="true"><span style="width:' + pct + '%"></span></div></td>' +
        '<td>' + (r.group === 'unseen' ? 'Unseen' : 'Seen before') + ' · pass ' + r.pass + '</td>' +
        '<td class="num">' + slots + '</td></tr>';
    }).join('');

    var v1Ids = v.offers.map(function (r) { return r.offer.id; });
    var gIds = g.offers.map(function (r) { return r.offer.id; });
    var common = v1Ids.filter(function (id) { return gIds.indexOf(id) >= 0; }).length;
    function li(r, other) {
      var shared = other.indexOf(r.offer.id) >= 0;
      return '<li class="' + (shared ? 'both' : 'only') + '"><span class="oid">' + esc(r.offer.id) + '</span> ' + esc(r.offer.merchant) +
        (shared ? '' : ' <span class="sr-only">(not in the other list)</span>') + '</li>';
    }

    var reservedOffers = Object.keys(sim.reservedCents);
    var reservedTotal = reservedOffers.reduce(function (s, k) { return s + sim.reservedCents[k]; }, 0);
    var activationsSim = sim.log.filter(function (e) { return e.type === 'activate'; }).length;

    var failure = '';
    if (ui.cid === results.failureCase.cardholderId) {
      var f = results.failureCase;
      failure = '<div class="r-section callout" id="failure-callout"><strong>Known failure case.</strong> ' +
        'No August travel spend, so V1 never surfaces ' + esc(f.offerId) + ' at ' + esc(f.merchant) + '. The generic benchmark ranks it #' + f.genericRank +
        '. On ' + shortDate(f.purchase.date) + ' this cardholder spent ' + money(f.purchase.amountCents) + ' there, above the ' + money(f.minSpendCents) +
        ' minimum, before the offer ended ' + shortDate(f.offerEnd) + '. ' +
        '<button type="button" class="link-btn" data-view-link="judge">See how to judge V1</button></div>';
    }

    body.innerHTML =
      '<p class="who">Cardholder <strong>' + esc(ui.cid) + '</strong> · visit ' + visit + ' · as of ' + esc(longDate(v.replayDate)) + '</p>' +
      failure +
      '<div class="r-section"><h3>Inventory for this cardholder</h3><div class="stats">' +
        '<div class="stat"><div class="n" id="stat-live">' + c.live + '</div><div class="l">Live offers</div></div>' +
        '<div class="stat"><div class="n" id="stat-eligible">' + c.eligible + '</div><div class="l">Eligible &amp; fundable</div></div>' +
        '<div class="stat"><div class="n" id="stat-unseen">' + c.unseen + '</div><div class="l">Unseen</div></div>' +
      '</div></div>' +
      '<div class="r-section"><h3>Why live offers drop out</h3><ul class="excl" id="exclusions">' +
        '<li><span class="k">' + ex.percent + '</span><span>Percentage offers. No verified maximum payout in the files, so none can be reserved.</span></li>' +
        '<li><span class="k">' + ex.unfunded + '</span><span>Fixed offers whose remaining budget cannot cover one more full reward.</span></li>' +
        '<li><span class="k">' + ex.activated + '</span><span>Already activated by this cardholder (shown under Activated).</span></li>' +
        '<li><span class="k">' + ex.redeemed + '</span><span>Already redeemed by this cardholder.</span></li>' +
        '<li><span class="k">' + c.seen + '</span><span>Eligible but seen before without activation. Ranked only after unseen offers run out.</span></li>' +
      '</ul><p class="small-note">' + ex.notLive + ' catalog offers are not running on the replay date. ' + c.eligibleMerchants + ' distinct merchants remain; at most one offer each.</p></div>' +
      '<div class="r-section"><h3>The five positions</h3>' +
        (v.offers.length ? '<div class="table-wrap"><table><caption class="sr-only">Ranked offers with the August category spend behind each position</caption>' +
          '<thead><tr><th class="num" scope="col">#</th><th scope="col">Offer</th><th class="num" scope="col">Aug. category spend</th><th scope="col">Exposure</th><th class="num" scope="col">Rewards left</th></tr></thead>' +
          '<tbody>' + rows + '</tbody></table></div>' : '<p class="who">No fundable offers remain for this cardholder.</p>') +
        '<p class="small-note">Order: unseen before seen, then this cardholder’s August spend in the offer’s category, then a fixed SHA-256 tie order. One offer per merchant; each category gets a turn before any repeats. No model, no prediction of purchase.</p>' +
      '</div>' +
      '<div class="r-section"><h3>Try it</h3><div class="actions">' +
        '<button type="button" class="btn btn-primary btn-sm" id="next-visit"' + (v.offers.length ? '' : ' disabled') + '>Simulate next visit</button>' +
        '<span class="small-note" style="margin:0">' + (v.offers.length ? 'Marks exactly these ' + v.offers.length + ' as seen and reranks. Refresh alone keeps the same order.' : 'Nothing is displayed, so there is nothing to mark as seen.') + '</span>' +
      '</div><p class="small-note" id="session-note">Session: ' + activationsSim + ' simulated activation' + (activationsSim === 1 ? '' : 's') + ', ' + money(reservedTotal) +
        ' reserved across all cardholders. Campaign balances are shared; Reset restores them.</p></div>' +
      '<div class="r-section"><h3>Benchmark comparison</h3><div class="compare" id="compare">' +
        '<div><h4>V1 (personal category spend)</h4><ol>' + v.offers.map(function (r) { return li(r, gIds); }).join('') + '</ol></div>' +
        '<div><h4>Generic benchmark</h4><ol>' + g.offers.map(function (r) { return li(r, v1Ids); }).join('') + '</ol></div>' +
      '</div><p class="small-note">' + common + ' of ' + Math.max(v1Ids.length, gIds.length) + ' in common; bold entries appear in only one list. The benchmark uses the same eligibility, funding, exposure, diversity and tie rules, but orders categories by total August spend across all ' +
        engine.cardholderCount.toLocaleString('en-US') + ' cardholders. It is a benchmark, not the bank’s current ordering, which is unknown.</p></div>';
  }

  // ---------- rendering: chrome ----------
  function renderChips() {
    $('chips').innerHTML = EXAMPLES.map(function (e) {
      var pressed = !ui.invalid && ui.cid === e.id;
      return '<button type="button" class="chip" data-cid="' + e.id + '" aria-pressed="' + pressed + '">' + e.id +
        (e.tag ? '<span class="chip-tag">· ' + e.tag + '</span>' : '') + '</button>';
    }).join('');
  }

  function renderAll() {
    var v = ui.invalid ? null : currentView();
    $('app-sub').textContent = ui.invalid ? 'No cardholder selected' : 'Card offers for ' + ui.cid + ' (sample cardholder)';
    renderChips();
    renderDiscover(v);
    renderActivated(v);
    renderReview(v);
    setTab(ui.tab);
    ui.arrivals = {};
    return v;
  }

  // ---------- actions ----------
  function hideToast() { $('toast').hidden = true; $('toast').innerHTML = ''; }
  function showToast(html, warn) {
    var t = $('toast');
    t.className = 'toast' + (warn ? ' warn' : '');
    t.innerHTML = html + '<button type="button" class="toast-close" aria-label="Dismiss message">✕</button>';
    t.hidden = false;
  }

  function loadCardholder(raw, opts) {
    var res = engine.normalizeId(raw);
    var input = $('cid');
    hideToast();
    if (!res.ok) {
      ui.invalid = res;
      input.setAttribute('aria-invalid', 'true');
      $('cid-error').textContent = res.error;
      renderAll();
      return false;
    }
    ui.invalid = null;
    input.removeAttribute('aria-invalid');
    $('cid-error').textContent = '';
    input.value = res.id;
    var changed = ui.cid !== res.id;
    ui.cid = res.id;
    if (changed) ui.tab = 'discover';
    var v = renderAll();
    if (!(opts && opts.silent)) {
      announce('Showing ' + v.offers.length + ' offer' + (v.offers.length === 1 ? '' : 's') + ' and ' + v.activated.length + ' activated for cardholder ' + res.id + '.');
    }
    return true;
  }

  function activateOffer(offerId, btn) {
    if (ui.busy || ui.invalid) return;
    var cid = ui.cid;
    var card = btn.closest('.offer');
    var list = Array.prototype.slice.call(document.querySelectorAll('#panel-discover .offer'));
    var index = list.indexOf(card);
    var before = currentView().offers.map(function (r) { return r.offer.id; });
    btn.disabled = true; // duplicate-click guard; the engine also refuses a second reservation
    var res = engine.activate(sim, cid, offerId);
    if (!res.ok) {
      renderAll();
      if (res.code !== 'already_activated') {
        showToast('<div class="toast-text"><strong>Offer no longer available</strong>' + esc(res.message) + ' Your offers were refreshed.</div>', true);
      }
      announce(res.message);
      return;
    }
    ui.busy = true;
    card.classList.add('leaving');
    setTimeout(function () {
      ui.busy = false;
      if (ui.cid !== cid || ui.invalid) { renderAll(); return; }
      var after = currentView().offers.map(function (r) { return r.offer.id; });
      after.forEach(function (id) { if (before.indexOf(id) < 0) ui.arrivals[id] = true; });
      var added = after.filter(function (id) { return before.indexOf(id) < 0; });
      var v = renderAll();
      var c = $('activated-count');
      c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump');
      var o = res.offer;
      showToast('<div class="toast-text"><strong>Offer activated</strong>' + esc(R.rewardLabel(o)) + ' cash back at ' + esc(o.merchant) +
        ' is reserved for you. Use your Hopper card by ' + shortDate(o.end) + '.</div><button type="button" data-goto="activated">View</button>');
      var newcomer = added.length ? engine.offer(added[0]) : null;
      announce('Activated ' + R.rewardLabel(o) + ' cash back at ' + o.merchant + '. Reserved and moved to Activated. ' +
        (newcomer ? newcomer.merchant + ' was added to your offers.' : (v.offers.length ? '' : 'No more offers are available right now.')));
      var plus = document.querySelectorAll('#panel-discover .plus');
      if (plus.length) plus[Math.min(index, plus.length - 1)].focus();
      else { var h = $('discover-heading'); if (h) h.focus(); }
    }, reduceMotion ? 0 : 220);
  }

  function nextVisit() {
    if (ui.invalid) return;
    var shown = currentView().offers.map(function (r) { return r.offer.id; });
    if (!shown.length) return;
    engine.markSeen(sim, ui.cid, shown);
    ui.visits[ui.cid] = (ui.visits[ui.cid] || 0) + 1;
    var v = renderAll();
    var fresh = v.offers.filter(function (r) { return shown.indexOf(r.offer.id) < 0; }).length;
    announce('Next visit simulated. ' + shown.length + ' offers marked seen. Now showing ' + v.offers.length + ' offers, ' + fresh + ' not shown last visit.');
    var b = $('next-visit'); if (b && !b.disabled) b.focus();
  }

  function resetAll() {
    freshState();
    $('cid').value = DEFAULT_ID;
    loadCardholder(DEFAULT_ID, { silent: true });
    setView('offers');
    announce('Reset. Every campaign balance and cardholder state is restored. Showing ' + DEFAULT_ID + '.');
  }

  function setView(view, focus) {
    ui.view = view;
    $('offers-view').hidden = view !== 'offers';
    $('judge-view').hidden = view !== 'judge';
    $('view-offers').toggleAttribute('aria-current', view === 'offers');
    $('view-judge').toggleAttribute('aria-current', view === 'judge');
    if (view === 'offers') $('view-offers').setAttribute('aria-current', 'page');
    else $('view-judge').setAttribute('aria-current', 'page');
    if (focus) { var h = $(view === 'judge' ? 'judge-title' : 'main'); if (h) h.focus(); window.scrollTo(0, 0); }
  }

  // ---------- judge view ----------
  function renderJudge() {
    var r = results, f = r.failureCase;
    var pct = function (x) { return x.toFixed(2) + '%'; };
    var gap = (r.gapPoints > 0 ? '+' : r.gapPoints < 0 ? '−' : '') + Math.abs(r.gapPoints).toFixed(2);
    $('judge-view').innerHTML = '<div class="judge">' +
      '<div class="card"><h1 id="judge-title" tabindex="-1">How to judge V1</h1>' +
        '<p class="lede">Three tests, in order of how much they can prove: a frozen historical replay, an honest failure case, and the live test that would actually decide whether V1 ships.</p></div>' +

      '<section class="card" aria-labelledby="j1"><div class="step-label">1 · Historical replay</div><h2 id="j1">V1 trailed the generic benchmark</h2>' +
        '<p>Replay at the start of ' + longDate(r.replayDate) + '. Sample: the ' + r.cohort.size + ' cardholders with no recorded offer impressions. ' +
        'A cardholder counts once if, between ' + shortDate(r.replayDate) + ' and the earlier of offer expiry or ' + shortDate(r.outcomeWindowEnd) + ', they made a purchase at a recommended merchant that met the minimum spend.</p>' +
        '<div class="tiles">' +
          '<div class="tile"><div class="lbl">V1 personal ranking</div><div class="big">' + pct(r.v1.rate) + '</div><div class="sub">' + r.v1.matched + ' of ' + r.cohort.size + ' matched</div></div>' +
          '<div class="tile"><div class="lbl">Generic benchmark</div><div class="big">' + pct(r.generic.rate) + '</div><div class="sub">' + r.generic.matched + ' of ' + r.cohort.size + ' matched</div></div>' +
          '<div class="tile neg"><div class="lbl">Gap, V1 minus benchmark</div><div class="big">' + gap + ' pp</div><div class="sub">' + r.v1.matched + ' vs ' + r.generic.matched + ' cardholders</div></div>' +
        '</div>' +
        '<p><strong>What this measures:</strong> overlap between recommendations and purchases that happened anyway, in a small sample, with no offer actually shown. It cannot establish causality or incremental spend. Later purchases are used only to score, never to rank.</p>' +
        '<p>Frozen check: all ' + r.frozenCheck.withFiveDistinctUnseenFundable.toLocaleString('en-US') + ' of ' + r.frozenCheck.cardholders.toLocaleString('en-US') +
        ' valid IDs received five distinct, unseen, fundable recommendations at the same instant. That is a per-cardholder check; it does not reserve ' + (r.frozenCheck.cardholders * 5).toLocaleString('en-US') + ' rewards.</p>' +
      '</section>' +

      '<section class="card" aria-labelledby="j2"><div class="step-label">2 · Failure case</div><h2 id="j2">' + esc(f.cardholderId) + ': no history, no recommendation</h2>' +
        '<p>' + esc(f.cardholderId) + ' had no August travel spend, so V1 ranks travel last and never shows ' + esc(f.offerId) + ' at ' + esc(f.merchant) + '. The generic benchmark ranked it #' + f.genericRank + '.</p>' +
        '<dl class="kv"><dt>Offer</dt><dd>' + money(f.rewardCents) + ' back on ' + money(f.minSpendCents) + '+ at ' + esc(f.merchant) + ', ends ' + shortDate(f.offerEnd) + '</dd>' +
        '<dt>August travel spend</dt><dd>' + money(f.augustCategorySpendCents) + '</dd>' +
        '<dt>Later purchase</dt><dd>' + money(f.purchase.amountCents) + ' at ' + esc(f.merchant) + ' on ' + shortDate(f.purchase.date) + ', above the minimum and before expiry</dd>' +
        '<dt>V1 top five</dt><dd class="oid">' + f.v1.join(' · ') + '</dd>' +
        '<dt>Generic top five</dt><dd class="oid">' + f.generic.join(' · ') + '</dd></dl>' +
        '<p style="margin-top:12px">This was a missed recommendation opportunity in replay; no offer was actually shown. One month of history cannot see infrequent categories such as travel. Next test: a longer spend history for infrequent categories.</p>' +
        '<div class="actions" style="margin-top:12px"><button type="button" class="btn btn-primary" id="inspect-failure">Inspect ' + esc(f.cardholderId) + ' in the demo</button></div>' +
      '</section>' +

      '<section class="card" aria-labelledby="j3"><div class="step-label">3 · Live test</div><h2 id="j3">What would actually decide it</h2>' +
        '<ul>' +
          '<li>Randomize eligible cardholders between the current ordering and V1, with comparable funded inventory, terms and placement.</li>' +
          '<li>Primary metric: 60-day total card spend per assigned cardholder, including cardholders who never open or use an offer.</li>' +
          '<li>Keep a separate no-offer holdout to measure the program’s own value, not just which ranking is better.</li>' +
          '<li>Ship only with credible lift and positive incremental bank contribution after cashback, fees and costs.</li>' +
          '<li>Monitor merchant iROAS, cashback cost, activation and redemption rates as guardrails, not as the success metric.</li>' +
          '<li>Require full and timely payment for every qualifying redemption: a promised reward is reserved at activation and never released early.</li>' +
        '</ul>' +
      '</section></div>';
  }

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.activate) { activateOffer(t.dataset.activate, t); return; }
    if (t.dataset.cid) { $('cid').value = t.dataset.cid; loadCardholder(t.dataset.cid); return; }
    if (t.dataset.goto) { hideToast(); setTab(t.dataset.goto, 'panel'); return; }
    if (t.dataset.view) { setView(t.dataset.view, true); return; }
    if (t.dataset.viewLink) { setView(t.dataset.viewLink, true); return; }
    if (t.classList.contains('toast-close')) { hideToast(); return; }
    switch (t.id) {
      case 'reset': resetAll(); break;
      case 'refresh':
        hideToast();
        var v = renderAll();
        announce('Refreshed. ' + v.offers.length + ' offers, same order: nothing changed since the last view.');
        $('refresh').focus();
        break;
      case 'next-visit': nextVisit(); break;
      case 'review-toggle': ui.reviewOpen = !ui.reviewOpen; renderReview(ui.invalid ? null : currentView()); $('review-toggle').focus(); break;
      case 'tab-discover': setTab('discover'); break;
      case 'tab-activated': hideToast(); setTab('activated'); break;
      case 'inspect-failure':
        $('cid').value = results.failureCase.cardholderId;
        loadCardholder(results.failureCase.cardholderId);
        ui.reviewOpen = true; renderReview(currentView());
        setView('offers');
        var callout = $('failure-callout');
        if (callout) { callout.setAttribute('tabindex', '-1'); callout.focus(); callout.scrollIntoView({ block: 'center' }); }
        break;
    }
  });

  $('id-form').addEventListener('submit', function (e) {
    e.preventDefault();
    loadCardholder($('cid').value);
  });

  document.querySelector('.tabs').addEventListener('keydown', function (e) {
    var keys = { ArrowLeft: 1, ArrowRight: 1, Home: 1, End: 1 };
    if (!keys[e.key]) return;
    e.preventDefault();
    var next = (e.key === 'Home') ? 'discover' : (e.key === 'End') ? 'activated' : (ui.tab === 'discover' ? 'activated' : 'discover');
    hideToast();
    setTab(next, 'tab');
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('toast').hidden) hideToast();
  });

  // ---------- boot ----------
  $('replay-date').textContent = longDate(engine.replayDate);
  $('replay-date').setAttribute('datetime', engine.replayDate);
  $('cid').value = DEFAULT_ID;
  renderJudge();
  loadCardholder(DEFAULT_ID, { silent: true });
  window.__hopper = { engine: engine, sim: function () { return sim; }, ui: function () { return ui; } }; // test hook (read-only use)
})();
