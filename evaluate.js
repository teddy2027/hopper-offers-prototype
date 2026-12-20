#!/usr/bin/env node
/* Frozen historical check. Uses src/ranker.js unchanged; later purchases are read
 * only here, after ranking, to score overlap. Writes build/results.json. */
'use strict';
const fs = require('fs');
const path = require('path');
const R = require('./src/ranker.js');

const B = path.join(__dirname, 'build');
const snap = JSON.parse(fs.readFileSync(path.join(B, 'snapshot.json'), 'utf8'));
const out = JSON.parse(fs.readFileSync(path.join(B, 'outcomes.json'), 'utf8'));
const eng = R.createEngine(snap);
const sim = eng.newSimulation(); // same instant for everyone; nothing is reserved
const windowEnd = out.windowEnd;

function firstMatch(cid, offers) {
  const purchases = out.purchases[cid] || [];
  for (const r of offers) {
    const o = r.offer;
    const end = o.end < windowEnd ? o.end : windowEnd;
    const hit = purchases.filter(p => p[1] === o.merchantId && p[0] >= out.replayDate && p[0] <= end && p[2] >= o.minSpendCents)
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))[0];
    if (hit) return { offerId: o.id, merchant: o.merchant, date: hit[0], amountCents: hit[2], minSpendCents: o.minSpendCents, end: o.end };
  }
  return null;
}

// Frozen check across every valid ID.
let allFive = 0;
for (const cid of eng.cardholders) {
  const v = eng.recommend(sim, cid);
  const ids = new Set(v.offers.map(x => x.offer.id));
  const merchants = new Set(v.offers.map(x => x.offer.merchantId));
  if (v.offers.length === 5 && ids.size === 5 && merchants.size === 5 &&
      v.offers.every(x => x.group === 'unseen' && x.availableCents >= x.offer.value * 100)) allFive++;
}

const cohort = out.cohort;
let v1 = 0, gen = 0;
for (const cid of cohort) {
  if (firstMatch(cid, eng.recommend(sim, cid).offers)) v1++;
  if (firstMatch(cid, eng.recommend(sim, cid, { mode: 'generic' }).offers)) gen++;
}
const pct = n => Math.round((n / cohort.length) * 10000) / 100;

const fc = 'H00763';
const fv = eng.recommend(sim, fc), fg = eng.recommend(sim, fc, { mode: 'generic' });
const missed = fg.offers.find(x => x.offer.id === 'F1152');
const missHit = firstMatch(fc, [missed]);

const results = {
  replayDate: out.replayDate,
  outcomeWindowEnd: windowEnd,
  frozenCheck: { cardholders: eng.cardholders.length, withFiveDistinctUnseenFundable: allFive },
  cohort: { size: cohort.length, definition: 'Cardholders with no recorded offer impressions in offer_events.csv' },
  v1: { matched: v1, rate: pct(v1) },
  generic: { matched: gen, rate: pct(gen) },
  gapPoints: Math.round((pct(v1) - pct(gen)) * 100) / 100,
  genericCategoryOrder: eng.genericCategoryOrder(),
  failureCase: {
    cardholderId: fc,
    offerId: 'F1152',
    merchant: missed && missed.offer.merchant,
    category: missed && missed.offer.category,
    augustCategorySpendCents: eng.categorySpendCents(fc, 'travel'),
    v1: fv.offers.map(x => x.offer.id),
    generic: fg.offers.map(x => x.offer.id),
    genericRank: missed && missed.rank,
    rewardCents: missed && missed.offer.value * 100,
    minSpendCents: missed && missed.offer.minSpendCents,
    offerEnd: missed && missed.offer.end,
    purchase: missHit && { date: missHit.date, amountCents: missHit.amountCents }
  }
};
fs.writeFileSync(path.join(B, 'results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ frozen: results.frozenCheck, v1: results.v1, generic: results.generic, gap: results.gapPoints, failure: results.failureCase }, null, 1));
