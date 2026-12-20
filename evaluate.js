#!/usr/bin/env node
/* Offline relevance check and the four selected historical examples.
 * Ranks with src/ranker.js unchanged at the frozen snapshot; later purchases
 * are read here only to score. Writes build/results.json (bundled, aggregates only). */
'use strict';
const fs = require('fs');
const path = require('path');
const R = require('./src/ranker.js');
const B = path.join(__dirname, 'build');
const snap = JSON.parse(fs.readFileSync(path.join(B, 'snapshot.json'), 'utf8'));
const ev = JSON.parse(fs.readFileSync(path.join(B, 'eval_inputs.json'), 'utf8'));
const eng = R.createEngine(snap);
const sim = eng.newSimulation();

function qualifying(cid, o) {
  const end = o.end < ev.evalEnd ? o.end : ev.evalEnd;
  return (ev.later[cid] || []).filter(p => p[1] === o.merchantId && p[0] >= snap.replayDate && p[0] <= end && p[2] >= o.minSpendCents)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0] || null;
}
const matched = (cid, list) => list.some(r => qualifying(cid, r.offer));

// Frozen snapshot coverage across all 4,000 IDs (no commitments made).
let fiveDistinct = 0;
for (const cid of eng.cardholders) {
  const r = eng.rank(sim, cid);
  if (r.offers.length === 5 && new Set(r.offers.map(x => x.merchantId)).size === 5) fiveDistinct++;
}

let v1 = 0, gen = 0, both = 0, v1Only = 0, genOnly = 0, neither = 0;
for (const cid of ev.cohort) {
  const a = matched(cid, eng.rank(sim, cid).offers);
  const b = matched(cid, eng.rank(sim, cid, { mode: 'generic' }).offers);
  v1 += a; gen += b;
  if (a && b) both++; else if (a) v1Only++; else if (b) genOnly++; else neither++;
}
const pct = n => Math.round(n / ev.cohort.length * 10000) / 100;

function example(cid, offerId) {
  const v = eng.rank(sim, cid).offers, g = eng.rank(sim, cid, { mode: 'generic' }).offers;
  const o = eng.offer(offerId);
  const hit = qualifying(cid, o);
  const pos = list => { const i = list.findIndex(r => r.offerId === offerId); return i < 0 ? null : i + 1; };
  return {
    cardholderId: cid, offerId, merchant: o.merchant, category: o.category, reward: R.rewardText(o),
    minSpendCents: o.minSpendCents, expires: o.end, v1Rank: pos(v), genericRank: pos(g),
    v1: v.map(r => r.offerId), generic: g.map(r => r.offerId),
    purchase: hit && { date: hit[0], amountCents: hit[2] }, inCohort: ev.cohort.includes(cid)
  };
}

// H01899: the 60-day check. Same engine, alternate lookback supplied only here.
const snap60 = Object.assign({}, snap, { spend: ev.spend60, lookback: ev.lookback60 });
const eng60 = R.createEngine(snap60);
const r60 = eng60.rank(eng60.newSimulation(), 'H01899').offers.map(r => r.offerId);
const travelOutside = (ev.priorOutsideLookback.H01899 || []).filter(t => t[2] === 'travel').sort((a, b) => b[3] - a[3])[0] || null;

const ex = {
  H02819: example('H02819', 'F1108'),
  H00763: example('H00763', 'F1152'),
  H00561: example('H00561', 'F1183'),
  H01899: Object.assign(example('H01899', 'F1163'), {
    travelSpend30Cents: eng.spendOf('H01899', 'travel'),
    travelOutsideLookback: travelOutside && { date: travelOutside[0], amountCents: travelOutside[3] },
    sixtyDay: r60, sixtyDayDisplaced: eng.rank(sim, 'H01899').offers.map(r => r.offerId).filter(id => !r60.includes(id)).map(id => ({ offerId: id, merchant: eng.offer(id).merchant }))
  })
};

const results = {
  replayDate: snap.replayDate, lookback: snap.lookback, evalEnd: ev.evalEnd,
  coverage: { cardholders: eng.cardholders.length, fiveDistinctEligible: fiveDistinct },
  cohort: ev.cohort.length,
  v1: { matched: v1, rate: pct(v1) }, generic: { matched: gen, rate: pct(gen) },
  diffPoints: Math.round((pct(v1) - pct(gen)) * 100) / 100,
  overlap: { both, v1Only, genericOnly: genOnly, neither },
  genericOrder: eng.genericCategoryOrder(),
  examples: ex
};
fs.writeFileSync(path.join(B, 'results.json'), JSON.stringify(results, null, 2));
console.log(`coverage ${fiveDistinct}/${eng.cardholders.length}; V1 ${v1}/${ev.cohort.length} (${pct(v1)}%) vs generic ${gen} (${pct(gen)}%); both ${both}, V1 only ${v1Only}, generic only ${genOnly}, neither ${neither}`);
for (const [k, e] of Object.entries(ex)) console.log(k, e.offerId, e.merchant, 'v1#' + e.v1Rank, 'gen#' + e.genericRank, JSON.stringify(e.purchase), e.inCohort ? 'cohort' : 'outside cohort');
console.log('H01899 60-day:', r60.join(' '), 'displaced:', JSON.stringify(ex.H01899.sixtyDayDisplaced), 'travel outside lookback:', JSON.stringify(ex.H01899.travelOutsideLookback), 'travel 30d:', ex.H01899.travelSpend30Cents);
