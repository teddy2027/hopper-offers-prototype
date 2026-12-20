/*
 * Hopper Offers V1 ranking engine.
 * Single source of truth for replay, eligibility, funding, affinity, exposure,
 * diversity, reasons, the generic benchmark and simulated reservations.
 * Pure and deterministic: no wall clock, no randomness, no network, no storage.
 * Works in Node (module.exports) and in the browser (window.HopperRanker).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HopperRanker = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_OFFERS = 5;
  var ENDING_SOON_DAYS = 6; // 0..6 days remaining = final seven calendar days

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

  // ---------- Dates (ISO calendar days, UTC arithmetic, never the wall clock) ----------
  function isoToDayNumber(iso) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!p) throw new Error('Invalid ISO date: ' + iso);
    return Math.round(Date.UTC(+p[1], +p[2] - 1, +p[3]) / 86400000);
  }

  // ---------- Money and copy ----------
  function formatDollars(cents) {
    var negative = cents < 0;
    cents = Math.abs(Math.round(cents));
    var whole = Math.floor(cents / 100), frac = cents % 100;
    var s = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (negative ? '-$' : '$') + s + (frac === 0 ? '' : '.' + (frac < 10 ? '0' : '') + frac);
  }

  var CATEGORY_PHRASE = {
    'grocery': 'groceries',
    'retail': 'retail shopping',
    'online retail': 'online shopping',
    'pharmacy': 'pharmacy purchases'
  };
  function categoryPhrase(category) {
    return CATEGORY_PHRASE[category] || category;
  }

  function rewardLabel(offer) {
    return offer.type === 'cashback_fixed' ? formatDollars(offer.value * 100) : offer.value + '%';
  }

  /** Exactly one factual reason. Spend-based when there is August history, terms-only otherwise. */
  function reason(offer, categorySpendCents) {
    if (categorySpendCents > 0) {
      return 'You spent ' + formatDollars(categorySpendCents) + ' on ' + categoryPhrase(offer.category) + ' in August.';
    }
    var terms = offer.minSpendCents > 0
      ? 'a single purchase of ' + formatDollars(offer.minSpendCents) + ' or more'
      : 'a single purchase';
    return 'Earn ' + rewardLabel(offer) + ' back on ' + terms + ' at ' + offer.merchant + '.';
  }

  // ---------- Engine ----------
  function createEngine(snapshot) {
    var replayDay = isoToDayNumber(snapshot.replayDate);
    var epochDay = isoToDayNumber(snapshot.epoch);
    var cats = snapshot.categories;
    var catIndex = {};
    cats.forEach(function (c, i) { catIndex[c] = i; });

    var holderIndex = {};
    snapshot.cardholders.forEach(function (id, i) { holderIndex[id] = i; });

    var offers = snapshot.offers.map(function (o) {
      return Object.assign({}, o, { startDay: isoToDayNumber(o.start), endDay: isoToDayNumber(o.end) });
    });
    var offerById = {};
    offers.forEach(function (o) { offerById[o.id] = o; });

    // An event date counts only if present and strictly before the replay instant (start of day).
    function happened(d) { return d >= 0 && epochDay + d < replayDay; }
    function isLive(o) { return o.startDay <= replayDay && replayDay <= o.endDay; }

    // Per-cardholder history as of replay, and campaign commitments.
    var history = {};
    var committedCents = {}; // fixed offers: reward_value once per unique prior activation
    Object.keys(snapshot.events).forEach(function (cid) {
      var h = { shown: {}, activated: {}, redeemed: {} };
      snapshot.events[cid].forEach(function (ev) {
        var o = offers[ev[0]];
        if (happened(ev[1])) h.shown[o.id] = true;
        if (happened(ev[2])) {
          if (!h.activated[o.id] && o.type === 'cashback_fixed') {
            committedCents[o.id] = (committedCents[o.id] || 0) + o.value * 100;
          }
          h.activated[o.id] = true;
        }
        if (happened(ev[3])) h.redeemed[o.id] = true; // excludes even when reward_paid is zero
      });
      history[cid] = h;
    });
    var EMPTY_HISTORY = { shown: {}, activated: {}, redeemed: {} };

    // Generic benchmark: total August category spend across every cardholder.
    var genericSpend = cats.map(function () { return 0; });
    snapshot.spend.forEach(function (row) { row.forEach(function (v, i) { genericSpend[i] += v; }); });

    var liveOffers = offers.filter(isLive);

    function normalizeId(raw) {
      var cleaned = String(raw == null ? '' : raw).replace(/\s+/g, '').toUpperCase();
      if (!cleaned) return { ok: false, input: raw, error: 'Enter a cardholder ID, for example H00454.' };
      if (!/^H\d{5}$/.test(cleaned)) {
        return { ok: false, input: raw, error: '“' + String(raw).trim() + '” is not a cardholder ID. IDs look like H00454.' };
      }
      if (!(cleaned in holderIndex)) {
        return { ok: false, input: raw, error: cleaned + ' is not in this 4,000-cardholder sample.' };
      }
      return { ok: true, id: cleaned };
    }

    function requireHolder(cid) {
      if (!(cid in holderIndex)) throw new Error('Unknown cardholder: ' + cid);
    }

    function categorySpendCents(cid, category) {
      return snapshot.spend[holderIndex[cid]][catIndex[category]] || 0;
    }

    // ---------- Simulation (in memory only) ----------
    function newSimulation() {
      return { reservedCents: {}, customers: {}, log: [] };
    }
    function customerState(sim, cid) {
      if (!sim.customers[cid]) sim.customers[cid] = { activated: [], activatedSet: {}, seen: {} };
      return sim.customers[cid];
    }
    function peekCustomer(sim, cid) {
      return (sim && sim.customers[cid]) || { activated: [], activatedSet: {}, seen: {} };
    }

    function availableCents(sim, o) {
      return o.budgetCents - (committedCents[o.id] || 0) - ((sim && sim.reservedCents[o.id]) || 0);
    }
    function isFundable(sim, o) {
      // Percentage offers have no verified maximum payout in the files: never invent a cap.
      if (o.type !== 'cashback_fixed') return false;
      return availableCents(sim, o) >= o.value * 100;
    }

    /** Classifies one live offer for a cardholder. Returns null when it is rankable. */
    function exclusionFor(sim, cid, o) {
      var h = history[cid] || EMPTY_HISTORY;
      var c = peekCustomer(sim, cid);
      if (h.redeemed[o.id]) return 'redeemed';
      if (h.activated[o.id] || c.activatedSet[o.id]) return 'activated';
      if (o.type !== 'cashback_fixed') return 'percent';
      if (!isFundable(sim, o)) return 'unfunded';
      return null;
    }

    function isSeen(sim, cid, o) {
      var h = history[cid] || EMPTY_HISTORY;
      return !!(h.shown[o.id] || peekCustomer(sim, cid).seen[o.id]);
    }

    function orderGroup(cid, list, weightOf) {
      return list.map(function (o) {
        return { o: o, w: weightOf(o), tie: sha256Hex(cid + '|' + o.id) };
      }).sort(function (a, b) {
        if (a.w !== b.w) return b.w - a.w;
        if (a.tie !== b.tie) return a.tie < b.tie ? -1 : 1;
        return a.o.id < b.o.id ? -1 : a.o.id > b.o.id ? 1 : 0;
      });
    }

    /** Diversity: one per merchant overall; one per category per pass; passes span each group. */
    function diversify(groups, limit) {
      var picks = [], usedMerchants = {};
      groups.forEach(function (g) {
        var remaining = g.items, pass = 0;
        while (remaining.length && picks.length < limit) {
          pass++;
          var usedCats = {}, next = [], pickedThisPass = false;
          remaining.forEach(function (it) {
            if (usedMerchants[it.o.merchantId]) return; // merchant already represented: drop
            if (picks.length < limit && !usedCats[it.o.category]) {
              usedCats[it.o.category] = true;
              usedMerchants[it.o.merchantId] = true;
              picks.push({ item: it, group: g.name, pass: pass });
              pickedThisPass = true;
            } else {
              next.push(it);
            }
          });
          remaining = next;
          if (!pickedThisPass) break;
        }
      });
      return picks;
    }

    function rankCore(sim, cid, mode) {
      var exclusions = { notLive: offers.length - liveOffers.length, redeemed: 0, activated: 0, percent: 0, unfunded: 0 };
      var unseen = [], seen = [];
      liveOffers.forEach(function (o) {
        var ex = exclusionFor(sim, cid, o);
        if (ex) { exclusions[ex]++; return; }
        (isSeen(sim, cid, o) ? seen : unseen).push(o);
      });
      var weightOf = mode === 'generic'
        ? function (o) { return genericSpend[catIndex[o.category]]; }
        : function (o) { return categorySpendCents(cid, o.category); };
      var picks = diversify([
        { name: 'unseen', items: orderGroup(cid, unseen, weightOf) },
        { name: 'seen', items: orderGroup(cid, seen, weightOf) }
      ], MAX_OFFERS);
      var eligible = unseen.concat(seen);
      var merchants = {};
      eligible.forEach(function (o) { merchants[o.merchantId] = true; });
      return {
        picks: picks,
        counts: {
          offers: offers.length,
          live: liveOffers.length,
          eligible: eligible.length,
          unseen: unseen.length,
          seen: seen.length,
          eligibleMerchants: Object.keys(merchants).length
        },
        exclusions: exclusions
      };
    }

    function daysLeft(o) { return o.endDay - replayDay; }

    function activatedList(sim, cid) {
      var h = history[cid] || EMPTY_HISTORY;
      var c = peekCustomer(sim, cid);
      var list = [];
      liveOffers.forEach(function (o) {
        if (h.redeemed[o.id]) return;
        var prior = !!h.activated[o.id], simulated = !!c.activatedSet[o.id];
        if (!prior && !simulated) return;
        var d = daysLeft(o);
        list.push({
          offer: o, daysLeft: d, endingSoon: d >= 0 && d <= ENDING_SOON_DAYS,
          source: prior ? 'history' : 'simulated'
        });
      });
      return list.sort(function (a, b) {
        if (a.offer.endDay !== b.offer.endDay) return a.offer.endDay - b.offer.endDay;
        return a.offer.id < b.offer.id ? -1 : 1;
      });
    }

    /** Ranked recommendations plus everything the reviewer panel needs. */
    function recommend(sim, cid, options) {
      requireHolder(cid);
      var mode = (options && options.mode) || 'v1';
      var core = rankCore(sim, cid, mode);
      var offersOut = core.picks.map(function (p, i) {
        var o = p.item.o;
        var spend = categorySpendCents(cid, o.category);
        return {
          rank: i + 1,
          offer: o,
          reason: reason(o, spend),
          categorySpendCents: spend,
          weightCents: p.item.w,
          group: p.group,
          pass: p.pass,
          daysLeft: daysLeft(o),
          endingSoon: daysLeft(o) >= 0 && daysLeft(o) <= ENDING_SOON_DAYS,
          availableCents: availableCents(sim, o)
        };
      });
      return {
        cardholderId: cid,
        mode: mode,
        replayDate: snapshot.replayDate,
        offers: offersOut,
        activated: activatedList(sim, cid),
        counts: core.counts,
        exclusions: core.exclusions
      };
    }

    /** Plus button: recheck eligibility and funding, then reserve the full reward. */
    function activate(sim, cid, offerId) {
      if (!(cid in holderIndex)) return { ok: false, code: 'unknown_cardholder', message: 'Unknown cardholder.' };
      var o = offerById[offerId];
      if (!o) return { ok: false, code: 'unknown_offer', message: 'This offer no longer exists.' };
      if (!isLive(o)) return { ok: false, code: 'not_live', message: 'This offer is not running on the replay date.' };
      var ex = exclusionFor(sim, cid, o);
      if (ex === 'activated') return { ok: false, code: 'already_activated', message: o.merchant + ' is already activated.' };
      if (ex === 'redeemed') return { ok: false, code: 'redeemed', message: 'This offer was already redeemed.' };
      if (ex === 'percent') return { ok: false, code: 'unfunded', message: 'This offer has no verified maximum payout, so it cannot be reserved.' };
      if (ex === 'unfunded') return { ok: false, code: 'unfunded', message: o.merchant + ' has no funds left for this offer.' };
      var cents = o.value * 100;
      sim.reservedCents[o.id] = (sim.reservedCents[o.id] || 0) + cents;
      var c = customerState(sim, cid);
      c.activatedSet[o.id] = true;
      c.activated.push(o.id);
      sim.log.push({ type: 'activate', cardholderId: cid, offerId: o.id, cents: cents });
      return {
        ok: true, code: 'reserved', offer: o, reservedCents: cents,
        remainingCents: availableCents(sim, o),
        message: rewardLabel(o) + ' back at ' + o.merchant + ' is activated and reserved.'
      };
    }

    /** Next visit: exactly the displayed offers become seen; then the caller reranks. */
    function markSeen(sim, cid, offerIds) {
      requireHolder(cid);
      var c = customerState(sim, cid);
      offerIds.forEach(function (id) { if (offerById[id]) c.seen[id] = true; });
      sim.log.push({ type: 'visit', cardholderId: cid, offerIds: offerIds.slice() });
    }

    return {
      replayDate: snapshot.replayDate,
      categories: cats.slice(),
      cardholderCount: snapshot.cardholders.length,
      cardholders: snapshot.cardholders,
      normalizeId: normalizeId,
      newSimulation: newSimulation,
      recommend: recommend,
      activate: activate,
      markSeen: markSeen,
      availableCents: function (sim, offerId) { return availableCents(sim, offerById[offerId]); },
      committedCents: function (offerId) { return committedCents[offerId] || 0; },
      offer: function (id) { return offerById[id]; },
      categorySpendCents: categorySpendCents,
      genericCategoryOrder: function () {
        return cats.map(function (c, i) { return { category: c, cents: genericSpend[i] }; })
          .sort(function (a, b) { return b.cents - a.cents; });
      },
      daysLeft: daysLeft
    };
  }

  return {
    createEngine: createEngine,
    reason: reason,
    formatDollars: formatDollars,
    categoryPhrase: categoryPhrase,
    rewardLabel: rewardLabel,
    sha256Hex: sha256Hex,
    isoToDayNumber: isoToDayNumber,
    MAX_OFFERS: MAX_OFFERS,
    ENDING_SOON_DAYS: ENDING_SOON_DAYS
  };
});
