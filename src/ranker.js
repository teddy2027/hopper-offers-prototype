/*
 * Card Offers V1 engine (30-day lookback).
 * The single source of truth for replay, eligibility, status, funding, affinity,
 * exposure, diversity, reasons, cashback history and simulated activations.
 * Pure and deterministic: no wall clock, randomness, storage or network.
 * Node: module.exports. Browser: window.OffersRanker.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OffersRanker = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_OFFERS = 5;
  var FLAG_DAYS = 6; // today plus the next six days = final seven calendar dates

  // ---------- SHA-256 (synchronous, UTF-8) for the deterministic tie order ----------
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function sha256Hex(str) {
    var bytes = utf8(str);
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    var hi = Math.floor(bitLen / 0x100000000), lo = bitLen >>> 0;
    bytes.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var off = 0; off < bytes.length; off += 64) {
      for (var t = 0; t < 16; t++) {
        var j = off + t * 4;
        w[t] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
      }
      for (t = 16; t < 64; t++) {
        var x = w[t - 15], y = w[t - 2];
        var s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        var s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
      for (t = 0; t < 64; t++) {
        var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        var ch = (e & f) ^ (~e & g);
        var t1 = (k + S1 + ch + K[t] + w[t]) >>> 0;
        var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        k = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
      h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + k) >>> 0;
    }
    var hex = '';
    for (var i = 0; i < 8; i++) hex += ('00000000' + h[i].toString(16)).slice(-8);
    return hex;
  }

  // ---------- Dates: ISO calendar days only ----------
  function dayNumber(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!p) throw new Error('Invalid ISO date: ' + iso);
    return Math.round(Date.UTC(+p[1], +p[2] - 1, +p[3]) / 86400000);
  }
  function isoFromDayNumber(n) {
    var d = new Date(n * 86400000);
    return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2);
  }

  // ---------- Money and copy ----------
  function money(cents, alwaysDecimals) {
    var neg = cents < 0; cents = Math.abs(Math.round(cents));
    var whole = Math.floor(cents / 100), frac = cents % 100;
    var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    var tail = (frac === 0 && !alwaysDecimals) ? '' : '.' + ('0' + frac).slice(-2);
    return (neg ? '-$' : '$') + s + tail;
  }
  var PHRASE = { 'grocery': 'groceries', 'online retail': 'online shopping', 'pharmacy': 'pharmacy purchases' };
  function categoryPhrase(c) { return PHRASE[c] || String(c).toLowerCase(); }
  function rewardText(o) { return o.type === 'cashback_fixed' ? money(o.value * 100) + ' back' : o.value + '% back'; }

  /** Exactly one factual reason per recommendation. */
  function reason(o, spendCents) {
    if (spendCents > 0) return 'You spent ' + money(spendCents, true) + ' on ' + categoryPhrase(o.category) + ' in the last 30 days.';
    var terms = o.minSpendCents > 0 ? ' when you spend ' + money(o.minSpendCents) + ' or more' : ' on a purchase';
    return 'Earn ' + rewardText(o) + terms + ' at ' + o.merchant + '.';
  }

  /** Customer-facing one-liner: the customer's own recent habit, then the concrete payoff of this offer.
   *  Inputs are lookback-only: 30-day spend, purchase count, and how many of those purchases met this offer's minimum.
   *  With no spend in the category it describes the terms only, without implying a preference. */
  var NOUN = { 'grocery': 'grocery', 'online retail': 'online' };
  function pitch(o, spendCents, count, qualifying) {
    if (!(spendCents > 0) || !(count > 0)) return reason(o, 0);
    var noun = NOUN[o.category] || String(o.category).toLowerCase();
    var min = o.minSpendCents, q = min > 0 ? qualifying : count;
    var payoff = rewardText(o);
    var minText = money(min) + ' or more';
    if (count === 1) {
      return 'Your last ' + noun + ' purchase was ' + money(spendCents, true) + '. ' +
        (q > 0 ? 'The next one like it here earns ' + payoff + '.' : 'Spend ' + money(min) + ' here and get ' + payoff + '.');
    }
    if (min === 0) return 'You made ' + count + ' ' + noun + ' purchases in the last 30 days. Your next one here earns ' + payoff + '.';
    if (q === count) return 'Your last ' + count + ' ' + noun + ' purchases were ' + (count === 2 ? 'both ' : 'all ') + minText + '. The next one here earns ' + payoff + '.';
    if (q > 0) return q + ' of your last ' + count + ' ' + noun + ' purchases ' + (q === 1 ? 'was ' : 'were ') + minText + '. Your next one here earns ' + payoff + '.';
    return 'You spent ' + money(spendCents, true) + ' on ' + categoryPhrase(o.category) + ' in the last 30 days. Spend ' + money(min) + ' here and get ' + payoff + '.';
  }

  function cardLabel(tier) { return (tier || 'Standard') + ' card'; }

  // ---------- Engine ----------
  function createEngine(snap) {
    var replay = dayNumber(snap.replayDate);
    var epoch = dayNumber(snap.epoch);
    var cashFrom = dayNumber(snap.cashbackFrom);
    var catIndex = {};
    snap.categories.forEach(function (c, i) { catIndex[c] = i; });
    var holderIndex = {};
    snap.cardholders.forEach(function (id, i) { holderIndex[id] = i; });
    var offers = snap.offers.map(function (o, i) {
      return Object.assign({}, o, { index: i, startDay: dayNumber(o.start), endDay: dayNumber(o.end) });
    });
    var byId = {};
    offers.forEach(function (o) { byId[o.id] = o; });
    function abs(d) { return d >= 0 ? epoch + d : -1; }
    function before(d) { return d >= 0 && epoch + d < replay; } // nonblank and strictly before the replay
    function isLive(o) { return o.startDay <= replay && replay <= o.endDay; }
    var live = offers.filter(isLive);

    var history = {}, committed = {}, priorCommitments = {};
    Object.keys(snap.events).forEach(function (cid) {
      var h = { shown: {}, activated: {}, redeemed: {}, rewards: [] };
      snap.events[cid].forEach(function (ev) {
        var o = offers[ev[0]];
        if (before(ev[1])) h.shown[o.id] = true;
        if (before(ev[2]) && !h.activated[o.id]) {
          h.activated[o.id] = true;
          if (o.type === 'cashback_fixed') {
            committed[o.id] = (committed[o.id] || 0) + o.value * 100;
            priorCommitments[o.id] = (priorCommitments[o.id] || 0) + 1;
          }
        }
        if (before(ev[3])) {
          h.redeemed[o.id] = true;
          if (abs(ev[3]) >= cashFrom) h.rewards.push({ offer: o, date: isoFromDayNumber(abs(ev[3])), cents: ev[4] < 0 ? 0 : ev[4], recorded: ev[4] >= 0 });
        }
      });
      h.rewards.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (a.offer.id < b.offer.id ? -1 : 1); });
      history[cid] = h;
    });
    var NONE = { shown: {}, activated: {}, redeemed: {}, rewards: [] };

    var genericSpend = snap.categories.map(function () { return 0; });
    snap.spend.forEach(function (row) { row.forEach(function (v, i) { genericSpend[i] += v; }); });

    function hist(cid) { return history[cid] || NONE; }
    function spendOf(cid, category) {
      var row = snap.spend[holderIndex[cid]];
      return (row && row[catIndex[category]]) || 0;
    }
    function countOf(cid, category) {
      var row = snap.count && snap.count[holderIndex[cid]];
      return row ? (row[catIndex[category]] || 0) : null;
    }
    function qualifyingOf(cid, o) {
      var Q = snap.qualify; if (!Q || o.minSpendCents <= 0) return null;
      var ci = catIndex[o.category], k = Q.thresholds[ci] ? Q.thresholds[ci].indexOf(o.minSpendCents) : -1;
      if (k < 0) return null;
      var row = Q.counts[holderIndex[cid]];
      return (row && row[ci] && row[ci][k]) || 0;
    }
    function pitchFor(cid, o) {
      var sp = spendOf(cid, o.category), n = countOf(cid, o.category), q = qualifyingOf(cid, o);
      if (n == null || (o.minSpendCents > 0 && q == null)) return reason(o, sp);
      return pitch(o, sp, n, q);
    }
    function requireHolder(cid) { if (!(cid in holderIndex)) throw new Error('Unknown cardholder: ' + cid); }

    function normalizeId(raw) {
      var s = String(raw == null ? '' : raw).replace(/\s+/g, '').toUpperCase();
      if (!s) return { ok: false, error: 'Enter a cardholder ID, for example H02819.' };
      if (!/^H\d{5}$/.test(s)) return { ok: false, error: 'That is not a cardholder ID. IDs look like H02819.' };
      if (!(s in holderIndex)) return { ok: false, error: s + ' is not one of the 4,000 cardholders in this sample.' };
      return { ok: true, id: s };
    }

    // ---------- Simulation state (in memory only) ----------
    function newSimulation() { return { reserved: {}, customers: {}, impressions: [], activations: [] }; }
    function cust(sim, cid) {
      if (!sim.customers[cid]) sim.customers[cid] = { activated: {}, seen: {} };
      return sim.customers[cid];
    }
    function peek(sim, cid) { return (sim && sim.customers[cid]) || { activated: {}, seen: {} }; }

    function funding(sim, offerId) {
      var o = byId[offerId];
      var sims = (sim && sim.reserved[offerId]) || 0;
      var avail = o.budgetCents - (committed[o.id] || 0) - sims;
      var unit = o.value * 100;
      return {
        offerId: o.id, type: o.type, budgetCents: o.budgetCents, rewardCents: o.type === 'cashback_fixed' ? unit : null,
        priorCommitments: priorCommitments[o.id] || 0, priorCommittedCents: committed[o.id] || 0,
        simulatedCents: sims, simulatedCommitments: o.type === 'cashback_fixed' ? sims / unit : 0,
        availableCents: avail, slots: o.type === 'cashback_fixed' ? Math.max(0, Math.floor(avail / unit)) : null,
        fundable: o.type === 'cashback_fixed' && avail >= unit
      };
    }

    function status(sim, cid, o) {
      var h = hist(cid), c = peek(sim, cid);
      if (h.redeemed[o.id]) return 'redeemed';
      if (h.activated[o.id] || c.activated[o.id]) return 'activated';
      if (o.type !== 'cashback_fixed') return 'percent';
      if (!funding(sim, o.id).fundable) return 'unfunded';
      return (h.shown[o.id] || c.seen[o.id]) ? 'seen' : 'unseen';
    }

    /** Diversity over pre-ordered groups. */
    function diversify(groups, limit) {
      var picks = [], usedMerchant = {};
      groups.forEach(function (g) {
        var rem = g.items, pass = 0;
        while (rem.length && picks.length < limit) {
          pass++;
          var usedCat = {}, next = [], any = false;
          rem.forEach(function (it) {
            if (usedMerchant[it.offer.merchantId]) return;
            if (picks.length < limit && !usedCat[it.offer.category]) {
              usedCat[it.offer.category] = true; usedMerchant[it.offer.merchantId] = true;
              picks.push(Object.assign({}, it, { pass: pass })); any = true;
            } else next.push(it);
          });
          rem = next;
          if (!any) break;
        }
      });
      return picks;
    }

    function decorate(cid, p, i) {
      var o = p.offer, spend = spendOf(cid, o.category);
      return {
        rank: i + 1, offerId: o.id, merchantId: o.merchantId, merchant: o.merchant, category: o.category,
        type: o.type, value: o.value, reward: rewardText(o), minSpendCents: o.minSpendCents, expires: o.end,
        daysLeft: o.endDay - replay, reason: reason(o, spend), pitch: pitchFor(cid, o), categorySpendCents: spend,
        group: p.group, pass: p.pass, offer: o
      };
    }

    /**
     * One ranking request. Returns the top five plus the ordered eligible inventory
     * (for local search and category filtering with the same rules).
     */
    function rank(sim, cid, options) {
      requireHolder(cid);
      var mode = (options && options.mode) || 'v1';
      var weight = mode === 'generic'
        ? function (o) { return genericSpend[catIndex[o.category]]; }
        : function (o) { return spendOf(cid, o.category); };
      var counts = { live: live.length, percent: 0, unfunded: 0, activated: 0, redeemed: 0, unseen: 0, seen: 0 };
      var groups = { unseen: [], seen: [] };
      live.forEach(function (o) {
        var s = status(sim, cid, o);
        counts[s]++;
        if (s === 'unseen' || s === 'seen') groups[s].push({ offer: o, group: s, weight: weight(o), tie: sha256Hex(cid + '|' + o.id) });
      });
      function order(list) {
        return list.sort(function (a, b) {
          if (a.weight !== b.weight) return b.weight - a.weight;
          if (a.tie !== b.tie) return a.tie < b.tie ? -1 : 1;
          return a.offer.id < b.offer.id ? -1 : a.offer.id > b.offer.id ? 1 : 0;
        });
      }
      var candidates = order(groups.unseen).concat(order(groups.seen));
      return {
        cardholderId: cid, mode: mode, replayDate: snap.replayDate,
        offers: select(cid, candidates, null),
        candidates: candidates,
        counts: counts
      };
    }

    function matches(o, f) {
      if (!f) return true;
      if (f.category && o.category !== f.category) return false;
      if (f.query) {
        var q = String(f.query).trim().toLowerCase();
        if (q && (o.merchant + ' ' + o.category + ' ' + (f.labels && f.labels[o.category] || '')).toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    }
    /** Local filter of a saved ranking result: same ordering and diversity, no new request. */
    function select(cid, candidates, filter) {
      var list = candidates.filter(function (it) { return matches(it.offer, filter); });
      var groups = [
        { items: list.filter(function (it) { return it.group === 'unseen'; }) },
        { items: list.filter(function (it) { return it.group === 'seen'; }) }
      ];
      return diversify(groups, MAX_OFFERS).map(function (p, i) { return decorate(cid, p, i); });
    }

    /** Explanation for one ranking result (category order, passes, skipped categories). */
    function explain(cid, result) {
      var cats = snap.categories.map(function (c) { return { category: c, cents: spendOf(cid, c) }; })
        .sort(function (a, b) { return b.cents - a.cents || (a.category < b.category ? -1 : 1); });
      var available = {};
      result.candidates.forEach(function (it) { available[it.offer.category] = (available[it.offer.category] || 0) + 1; });
      var picked = {};
      result.offers.forEach(function (r) { picked[r.category] = true; });
      return {
        categories: cats.map(function (c) {
          return { category: c.category, cents: c.cents, eligibleOffers: available[c.category] || 0, picked: !!picked[c.category] };
        }),
        unseen: result.counts.unseen, seen: result.counts.seen
      };
    }

    function openActivations(sim, cid) {
      requireHolder(cid);
      var h = hist(cid), c = peek(sim, cid), out = [];
      live.forEach(function (o) {
        if (h.redeemed[o.id]) return;
        if (!h.activated[o.id] && !c.activated[o.id]) return;
        var d = o.endDay - replay;
        out.push({ offerId: o.id, offer: o, merchant: o.merchant, merchantId: o.merchantId, category: o.category,
          reward: rewardText(o), minSpendCents: o.minSpendCents, expires: o.end, daysLeft: d,
          endingSoon: d >= 0 && d <= FLAG_DAYS, source: h.activated[o.id] ? 'history' : 'simulated' });
      });
      return out.sort(function (a, b) { return a.offer.endDay - b.offer.endDay || (a.offerId < b.offerId ? -1 : 1); });
    }

    /** Recorded cashback, Sep 1 through the day before replay. Activations never add to it. */
    function cashback(cid) {
      requireHolder(cid);
      var h = hist(cid);
      var paid = h.rewards.filter(function (r) { return r.cents > 0; });
      var zero = h.rewards.filter(function (r) { return r.cents === 0; });
      return {
        complete: snap.dataComplete !== false,
        from: snap.cashbackFrom, to: isoFromDayNumber(replay - 1),
        earnedCents: paid.reduce(function (s, r) { return s + r.cents; }, 0),
        items: paid.map(function (r) { return { offerId: r.offer.id, merchant: r.offer.merchant, merchantId: r.offer.merchantId, date: r.date, cents: r.cents }; }),
        zeroItems: zero.map(function (r) { return { offerId: r.offer.id, merchant: r.offer.merchant, merchantId: r.offer.merchantId, date: r.date, cents: 0 }; })
      };
    }

    function card(cid) {
      requireHolder(cid);
      var tier = snap.tiers[holderIndex[cid]];
      return { tier: tier, label: cardLabel(tier) };
    }

    /** Atomic, idempotent activation keyed by cardholder and offer. Reserves the full reward once. */
    function activate(sim, cid, offerId) {
      if (!(cid in holderIndex)) return { ok: false, code: 'unknown_cardholder', message: 'Unknown cardholder.' };
      var o = byId[offerId];
      if (!o) return { ok: false, code: 'unknown_offer', message: 'This offer is no longer available.' };
      if (!isLive(o)) return { ok: false, code: 'expired', message: 'This offer is no longer available.' };
      var s = status(sim, cid, o);
      if (s === 'activated') return { ok: true, code: 'already_activated', offer: o, idempotent: true };
      if (s === 'redeemed') return { ok: false, code: 'redeemed', message: 'This offer is no longer available.' };
      if (s === 'percent' || s === 'unfunded') return { ok: false, code: 'unavailable', message: 'This offer is no longer available.' };
      var unit = o.value * 100;
      sim.reserved[o.id] = (sim.reserved[o.id] || 0) + unit;
      cust(sim, cid).activated[o.id] = true;
      sim.activations.push({ cardholderId: cid, offerId: o.id, cents: unit });
      return { ok: true, code: 'activated', offer: o, reservedCents: unit, funding: funding(sim, o.id) };
    }

    /** A real view: the offer becomes "seen" for the next ranking request. Reserves nothing. */
    function logImpression(sim, cid, rec) {
      requireHolder(cid);
      if (!byId[rec.offerId]) return false;
      var c = cust(sim, cid);
      var first = !c.seen[rec.offerId];
      c.seen[rec.offerId] = true;
      sim.impressions.push(Object.assign({ cardholderId: cid }, rec));
      return first;
    }

    return {
      replayDate: snap.replayDate, lookback: snap.lookback.slice(), categories: snap.categories.slice(),
      cardholders: snap.cardholders, cardholderCount: snap.cardholders.length,
      normalizeId: normalizeId, newSimulation: newSimulation, rank: rank, select: select, explain: explain,
      activate: activate, logImpression: logImpression, openActivations: openActivations,
      cashback: cashback, card: card, funding: funding, offer: function (id) { return byId[id]; },
      spendOf: spendOf, countOf: countOf, pitchFor: pitchFor, status: status, liveOffers: function () { return live.slice(); },
      genericCategoryOrder: function () {
        return snap.categories.map(function (c, i) { return { category: c, cents: genericSpend[i] }; })
          .sort(function (a, b) { return b.cents - a.cents; });
      }
    };
  }

  return {
    createEngine: createEngine, reason: reason, pitch: pitch, money: money, rewardText: rewardText, categoryPhrase: categoryPhrase,
    cardLabel: cardLabel, sha256Hex: sha256Hex, dayNumber: dayNumber, MAX_OFFERS: MAX_OFFERS, FLAG_DAYS: FLAG_DAYS
  };
});
