'use strict';
// Engine tests. Run after prepare.py, tests/oracle.py and evaluate.js: node --test tests/engine.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const R = require('../src/ranker.js');

const B = path.join(__dirname, '..', 'build');
const snap = JSON.parse(fs.readFileSync(path.join(B, 'snapshot.json'), 'utf8'));
const oracle = JSON.parse(fs.readFileSync(path.join(B, 'oracle.json'), 'utf8'));
const results = JSON.parse(fs.readFileSync(path.join(B, 'results.json'), 'utf8'));
const eng = R.createEngine(snap);
const ids = r => r.offers.map(x => x.offerId);

const WORKBOOK = {
  H02819: ['F1108', 'F1161', 'F1016', 'F1033', 'F1134'],
  H00763: ['F1152', 'F1117', 'F1057', 'F1013', 'F1177'],
  H00561: ['F1037', 'F1013', 'F1131', 'F1183', 'F1108'],
  H01899: ['F1134', 'F1107', 'F1045', 'F1028', 'F1185']
};
const NEXT = ['F1092', 'F1153', 'F1008', 'F1060', 'F1144'];

test('workbook: 25 positions, including "H02819 next" after viewing five and activating Atlas', () => {
  const sim = eng.newSimulation();
  for (const [cid, exp] of Object.entries(WORKBOOK)) assert.deepEqual(ids(eng.rank(sim, cid)), exp, cid);
  const first = eng.rank(sim, 'H02819');
  first.offers.forEach(r => eng.logImpression(sim, 'H02819', { offerId: r.offerId, position: r.rank, requestId: 1 }));
  assert.equal(eng.activate(sim, 'H02819', 'F1108').code, 'activated');
  const next = eng.rank(sim, 'H02819');
  assert.deepEqual(ids(next), NEXT);
  assert.deepEqual(next.offers.map(r => r.merchant), ['Lumen Beauty', 'Coastline Hotels', 'Valley Express', 'Diner Express', 'Clickwise Place']);
  assert.equal(next.offers[0].category, 'retail', 'retail still ranks first');
  assert.deepEqual(next.offers.map(r => r.group), ['unseen', 'unseen', 'unseen', 'unseen', 'unseen']);
  assert.deepEqual(oracle._H02819_next, NEXT);
});

test('H02819 walkthrough numbers: reasons, inventory, funding, cashback and activations', () => {
  const sim = eng.newSimulation();
  const r = eng.rank(sim, 'H02819');
  assert.equal(r.counts.unseen, 75);
  assert.equal(r.counts.seen, 2);
  assert.deepEqual(r.offers.map(x => x.reason), [
    'You spent $808.42 on retail in the last 30 days.',
    'You spent $704.26 on travel in the last 30 days.',
    'You spent $648.83 on groceries in the last 30 days.',
    'You spent $387.63 on dining in the last 30 days.',
    'You spent $182.29 on online shopping in the last 30 days.'
  ]);
  const atlas = r.offers[0];
  assert.equal(atlas.reward, '$5 back');
  assert.equal(atlas.minSpendCents, 7500);
  assert.equal(atlas.expires, '2026-11-26');
  assert.equal(eng.spendOf('H02819', 'home improvement'), 42296);
  assert.equal(eng.spendOf('H02819', 'entertainment'), 15510);
  let f = eng.funding(sim, 'F1108');
  assert.deepEqual([f.budgetCents, f.priorCommitments, f.availableCents, f.slots], [200000, 6, 197000, 394]);
  assert.deepEqual(eng.card('H02819'), { tier: 'Standard', label: 'Standard card' });
  const cb = eng.cashback('H02819');
  assert.equal(cb.earnedCents, 2000);
  assert.deepEqual(cb.items.map(i => [i.offerId, i.merchant, i.date, i.cents]), [['F1185', 'Junction Market', '2026-10-09', 2000]]);
  assert.deepEqual([cb.from, cb.to], ['2026-09-01', '2026-10-14']);
  assert.deepEqual(eng.openActivations(sim, 'H02819').map(a => [a.offerId, a.daysLeft, a.endingSoon]), [['F1187', 0, true]]);
  eng.activate(sim, 'H02819', 'F1108');
  f = eng.funding(sim, 'F1108');
  assert.deepEqual([f.availableCents, f.slots], [196500, 393]);
  assert.deepEqual(eng.openActivations(sim, 'H02819').map(a => a.offerId), ['F1187', 'F1108']);
  assert.equal(eng.cashback('H02819').earnedCents, 2000, 'activation never adds to earned cashback');
});

test('catalog facts on the replay date', () => {
  const sim = eng.newSimulation();
  const live = eng.liveOffers();
  assert.equal(live.length, 173);
  assert.equal(live.filter(o => o.type === 'cashback_percent').length, 90);
  const fixed = live.filter(o => o.type === 'cashback_fixed');
  assert.equal(fixed.filter(o => !eng.funding(sim, o.id).fundable).length, 4);
  const ok = fixed.filter(o => eng.funding(sim, o.id).fundable);
  assert.equal(ok.length, 79);
  assert.equal(new Set(ok.map(o => o.merchantId)).size, 71);
  assert.equal(new Set(ok.map(o => o.category)).size, 8);
});

test('all 4,000 IDs: matches the independent Python oracle; five distinct eligible merchants; no commitments', () => {
  const sim = eng.newSimulation();
  let n = 0;
  for (const cid of eng.cardholders) {
    const r = eng.rank(sim, cid);
    assert.deepEqual(r.offers.map(x => [x.offerId, x.reason, x.reward, x.expires]), oracle[cid].v1.map(x => [x[0], x[1], x[2], x[4]]), cid);
    assert.deepEqual(r.offers.map(x => x.minSpendCents), oracle[cid].v1.map(x => Math.round(Number(x[3]) * 100)));
    assert.deepEqual(r.offers.map(x => x.pitch), oracle[cid].v1.map(x => x[5]), cid + ' customer one-liner');
    assert.deepEqual(ids(eng.rank(sim, cid, { mode: 'generic' })), oracle[cid].generic, cid + ' generic');
    assert.equal(new Set(r.offers.map(x => x.merchantId)).size, 5);
    assert.ok(r.offers.every(x => x.type === 'cashback_fixed' && eng.funding(sim, x.offerId).fundable));
    assert.deepEqual(ids(eng.rank(sim, cid)), ids(r), 'repeat request is stable');
    n++;
  }
  assert.equal(n, 4000);
  assert.deepEqual(sim.reserved, {});
  assert.deepEqual(sim.activations, []);
});

test('offline evaluation: 75 vs 73 of 400 and the four selected examples', () => {
  assert.equal(results.cohort, 400);
  assert.deepEqual([results.v1.matched, results.v1.rate, results.generic.matched, results.generic.rate, results.diffPoints], [75, 18.75, 73, 18.25, 0.5]);
  assert.deepEqual(results.overlap, { both: 67, v1Only: 8, genericOnly: 6, neither: 319 });
  assert.equal(results.coverage.fiveDistinctEligible, 4000);
  const e = results.examples;
  assert.deepEqual([e.H02819.v1Rank, e.H02819.genericRank, e.H02819.purchase, e.H02819.inCohort], [1, 1, { date: '2026-10-31', amountCents: 10205 }, false]);
  assert.deepEqual([e.H00763.merchant, e.H00763.v1Rank, e.H00763.genericRank, e.H00763.purchase, e.H00763.expires], ['RailNorth House', 1, 2, { date: '2026-10-26', amountCents: 85919 }, '2026-10-27']);
  assert.deepEqual([e.H00561.merchant, e.H00561.v1Rank, e.H00561.genericRank, e.H00561.purchase, e.H00561.minSpendCents], ['PetroMax', 4, null, { date: '2026-10-28', amountCents: 5795 }, 5000]);
  assert.deepEqual([e.H01899.merchant, e.H01899.v1Rank, e.H01899.genericRank, e.H01899.purchase, e.H01899.minSpendCents], ['Wayfare Rentals', null, 2, { date: '2026-10-18', amountCents: 40485 }, 30000]);
  assert.deepEqual(e.H01899.travelOutsideLookback, { date: '2026-09-08', amountCents: 68923 });
  assert.equal(e.H01899.travelSpend30Cents, 0);
  assert.equal(e.H01899.sixtyDay[0], 'F1163');
  assert.deepEqual(e.H01899.sixtyDayDisplaced.map(d => d.merchant), ['Junction Market']);
});

test('customer one-liner: H02819 lines and every branch, lookback-only', () => {
  const r = eng.rank(eng.newSimulation(), 'H02819');
  assert.deepEqual(r.offers.map(x => x.pitch), [
    '4 of your last 8 retail purchases were $75 or more. Your next one here earns $5 back.',
    'Your last travel purchase was $704.26. The next one like it here earns $100 back.',
    '5 of your last 6 grocery purchases were $50 or more. Your next one here earns $25 back.',
    'You spent $387.63 on dining in the last 30 days. Spend $75 here and get $15 back.',
    'You spent $182.29 on online shopping in the last 30 days. Spend $100 here and get $15 back.'
  ]);
  const o = { merchant: 'Test Shop', category: 'grocery', type: 'cashback_fixed', value: 10, minSpendCents: 5000 };
  assert.equal(R.pitch(o, 0, 0, 0), 'Earn $10 back when you spend $50 or more at Test Shop.', 'zero spend: terms only');
  assert.equal(R.pitch(o, 4000, 1, 0), 'Your last grocery purchase was $40.00. Spend $50 here and get $10 back.');
  assert.equal(R.pitch(o, 6000, 1, 1), 'Your last grocery purchase was $60.00. The next one like it here earns $10 back.');
  assert.equal(R.pitch(o, 12000, 2, 2), 'Your last 2 grocery purchases were both $50 or more. The next one here earns $10 back.');
  assert.equal(R.pitch(o, 30000, 3, 3), 'Your last 3 grocery purchases were all $50 or more. The next one here earns $10 back.');
  assert.equal(R.pitch(o, 9000, 3, 1), '1 of your last 3 grocery purchases was $50 or more. Your next one here earns $10 back.');
  assert.equal(R.pitch(o, 9000, 3, 0), 'You spent $90.00 on groceries in the last 30 days. Spend $50 here and get $10 back.');
  assert.equal(R.pitch(Object.assign({}, o, { minSpendCents: 0 }), 9000, 3, null), 'You made 3 grocery purchases in the last 30 days. Your next one here earns $10 back.');
  assert.equal(R.pitch(Object.assign({}, o, { type: 'cashback_percent', category: 'online retail' }), 9000, 3, 2), '2 of your last 3 online purchases were $50 or more. Your next one here earns 10% back.');
  // Missing counts fall back to the factual reason, never to a guess.
  const bare = R.createEngine(Object.assign({}, snap, { count: undefined, qualify: undefined }));
  assert.equal(bare.rank(bare.newSimulation(), 'H02819').offers[0].pitch, 'You spent $808.42 on retail in the last 30 days.');
  // The pitch inputs are lookback-only: counts never exceed what the 30-day spend implies.
  for (let i = 0; i < snap.cardholders.length; i++) snap.count[i].forEach((n, c) => assert.ok(n === 0 || snap.spend[i][c] > 0));
});

test('reason and money formatting', () => {
  assert.equal(R.money(120000, true), '$1,200.00');
  assert.equal(R.money(80842, true), '$808.42');
  assert.equal(R.money(500), '$5');
  const o = { category: 'pharmacy', type: 'cashback_fixed', value: 10, minSpendCents: 7500, merchant: 'HealthHub' };
  assert.equal(R.reason(o, 123456), 'You spent $1,234.56 on pharmacy purchases in the last 30 days.');
  assert.equal(R.reason({ ...o, category: 'home improvement' }, 100000), 'You spent $1,000.00 on home improvement in the last 30 days.');
  assert.equal(R.reason(o, 0), 'Earn $10 back when you spend $75 or more at HealthHub.');
  assert.equal(R.reason({ ...o, minSpendCents: 0 }, 0), 'Earn $10 back on a purchase at HealthHub.');
  assert.equal(R.rewardText({ type: 'cashback_percent', value: 10 }), '10% back');
  for (const s of ['', 'abc', 'H02819|F1108', 'Café|日本']) assert.equal(R.sha256Hex(s), crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
});

test('H02122 percentage format: open F1096 shows 10% back on $20 through Nov 3 and cannot be newly reserved', () => {
  const sim = eng.newSimulation();
  const a = eng.openActivations(sim, 'H02122').find(x => x.offerId === 'F1096');
  assert.ok(a);
  assert.deepEqual([a.merchant, a.reward, a.minSpendCents, a.expires], ['Urban Outfit House', '10% back', 2000, '2026-11-03']);
  const pct = eng.liveOffers().find(o => o.type === 'cashback_percent' && eng.status(sim, 'H00001', o) === 'percent');
  assert.equal(eng.activate(sim, 'H00001', pct.id).code, 'unavailable');
});

test('H00763 starts with $0.00 earned and zero activations; prior $0 redemptions stay out of earned', () => {
  const sim = eng.newSimulation();
  assert.equal(eng.cashback('H00763').earnedCents, 0);
  assert.equal(eng.cashback('H00763').items.length, 0);
  assert.equal(eng.cashback('H00763').complete, true);
  assert.equal(eng.openActivations(sim, 'H00763').length, 0);
  const cb = eng.cashback('H01377');
  assert.ok(cb.zeroItems.some(z => z.offerId === 'F1032' && z.date === '2026-10-07'));
  assert.ok(!cb.items.some(z => z.offerId === 'F1032'));
});

test('ID lookup: trimmed and case-insensitive for all 4,000; invalid never resolves', () => {
  for (const cid of eng.cardholders) assert.equal(eng.normalizeId('  ' + cid.toLowerCase().replace(/(\d{2})/, '$1 ') + ' ').id, cid);
  for (const bad of ['', '  ', 'H04001', 'H00000', 'H2819', 'X02819', 'H02819x', null]) {
    const r = eng.normalizeId(bad);
    assert.equal(r.ok, false); assert.equal(r.id, undefined); assert.ok(r.error);
  }
  assert.throws(() => eng.rank(eng.newSimulation(), 'H99999'));
});

test('local filtering uses the same order and diversity, reaching beyond the five', () => {
  const sim = eng.newSimulation();
  const r = eng.rank(sim, 'H02819');
  const retail = eng.select('H02819', r.candidates, { category: 'retail' });
  assert.ok(retail.length > 0 && retail.length <= 5);
  assert.ok(retail.every(x => x.category === 'retail'));
  assert.equal(new Set(retail.map(x => x.merchantId)).size, retail.length);
  assert.equal(retail[0].offerId, 'F1108');
  const q = eng.select('H02819', r.candidates, { query: 'lumen' });
  assert.ok(q.length >= 1 && q.every(x => /lumen/i.test(x.merchant)));
  assert.ok(!ids(r).includes(q[0].offerId), 'search reaches merchants outside the five');
  assert.deepEqual(eng.select('H02819', r.candidates, { query: 'GROCERIES', labels: { grocery: 'Groceries' } }).map(x => x.category).filter((c, i, a) => a.indexOf(c) === i), ['grocery']);
  assert.deepEqual(eng.select('H02819', r.candidates, { query: 'zzzz' }), []);
  assert.deepEqual(eng.select('H02819', r.candidates, null).map(x => x.offerId), ids(r));
});

test('partial viewing: unseen items from the first request can return', () => {
  const sim = eng.newSimulation();
  const first = ids(eng.rank(sim, 'H02819'));
  eng.logImpression(sim, 'H02819', { offerId: first[0] });
  eng.logImpression(sim, 'H02819', { offerId: first[1] });
  const next = ids(eng.rank(sim, 'H02819'));
  assert.ok(!next.includes(first[0]) && !next.includes(first[1]));
  assert.ok(next.includes(first[2]) && next.includes(first[3]) && next.includes(first[4]));
  assert.deepEqual(eng.rank(eng.newSimulation(), 'H00561').offers.map(x => x.offerId), WORKBOOK.H00561, 'isolated by customer');
});

// ---------- synthetic snapshots ----------
const EPOCH = '2026-01-01';
const dn = iso => R.dayNumber(iso) - R.dayNumber(EPOCH);
function mk({ offers, events = {}, spend, holders = ['H00001', 'H00002', 'H00003'], complete = true }) {
  return R.createEngine({
    replayDate: '2026-10-15', epoch: EPOCH, lookback: ['2026-09-15', '2026-10-14'], cashbackFrom: '2026-09-01',
    categories: ['dining', 'grocery', 'travel'], cardholders: holders, tiers: holders.map(() => 'Rewards'), dataComplete: complete,
    offers: offers.map(o => Object.assign({ type: 'cashback_fixed', value: 10, minSpendCents: 2500, start: '2026-10-01', end: '2026-11-30', budgetCents: 100000, category: 'dining' }, o)),
    events, spend: spend || holders.map(() => [0, 0, 0])
  });
}

test('no history: terms-only reason; tie order by SHA-256 then offer ID', () => {
  const e = mk({ offers: [{ id: 'F1', merchantId: 'M1', merchant: 'A' }, { id: 'F2', merchantId: 'M2', merchant: 'B', category: 'grocery', minSpendCents: 0 }] });
  const r = e.rank(e.newSimulation(), 'H00001');
  const exp = ['F1', 'F2'].sort((a, b) => (R.sha256Hex('H00001|' + a) < R.sha256Hex('H00001|' + b) ? -1 : 1));
  assert.deepEqual(ids(r), exp);
  assert.equal(r.offers.find(x => x.offerId === 'F2').reason, 'Earn $10 back on a purchase at B.');
  assert.ok(r.offers.every(x => !/spent|you’ll|you will|love/i.test(x.reason)));
});

test('group precedence and category passes', () => {
  const e = mk({
    offers: [
      { id: 'F1', merchantId: 'M1', merchant: 'G1', category: 'grocery' }, { id: 'F2', merchantId: 'M2', merchant: 'G2', category: 'grocery' },
      { id: 'F3', merchantId: 'M3', merchant: 'D1', category: 'dining' }, { id: 'F4', merchantId: 'M4', merchant: 'T1', category: 'travel' },
      { id: 'F5', merchantId: 'M5', merchant: 'G3', category: 'grocery' }],
    events: { H00001: [[4, dn('2026-10-01'), -1, -1, -1]] },
    spend: [[100, 900, 0], [0, 0, 0], [0, 0, 0]]
  });
  const r = e.rank(e.newSimulation(), 'H00001');
  assert.deepEqual(r.offers.map(x => [x.category, x.group, x.pass]),
    [['grocery', 'unseen', 1], ['dining', 'unseen', 1], ['travel', 'unseen', 1], ['grocery', 'unseen', 2], ['grocery', 'seen', 1]]);
});

test('sparse supply, expiry boundary, strict-before dates and unique commitments', () => {
  const e = mk({
    offers: [
      { id: 'F1', merchantId: 'M1', merchant: 'A', end: '2026-10-21' }, { id: 'F2', merchantId: 'M1', merchant: 'A', end: '2026-10-22' },
      { id: 'F3', merchantId: 'M3', merchant: 'C', type: 'cashback_percent' }, { id: 'F4', merchantId: 'M4', merchant: 'D', end: '2026-10-14' },
      { id: 'F5', merchantId: 'M5', merchant: 'E', category: 'travel', budgetCents: 2000 }],
    events: {
      H00002: [[4, dn('2026-09-01'), dn('2026-09-02'), -1, -1], [4, dn('2026-09-01'), dn('2026-09-03'), -1, -1]], // duplicate row: one commitment
      H00003: [[0, dn('2026-10-15'), dn('2026-10-15'), -1, -1]]                                                      // on replay day: ignored
    }
  });
  const sim = e.newSimulation();
  assert.equal(e.funding(sim, 'F5').priorCommitments, 1);
  assert.equal(e.rank(sim, 'H00001').offers.length, 2, 'one per merchant, never relaxed');
  assert.equal(e.rank(sim, 'H00003').offers.find(x => x.offerId === 'F1' || x.offerId === 'F2').group, 'unseen');
  assert.equal(e.openActivations(sim, 'H00003').length, 0);
  e.activate(sim, 'H00001', 'F2'); e.activate(sim, 'H00001', 'F1');
  assert.deepEqual(e.openActivations(sim, 'H00001').map(a => [a.offerId, a.daysLeft, a.endingSoon]), [['F1', 6, true], ['F2', 7, false]]);
});

test('activation: idempotent, last slot protected, failure preserves prior commitments, reset restores', () => {
  const e = mk({ offers: [{ id: 'F1', merchantId: 'M1', merchant: 'A', budgetCents: 3000 }],
    events: { H00003: [[0, dn('2026-09-01'), dn('2026-09-02'), dn('2026-09-20'), 1000]] } }); // redeemed still commits
  const sim = e.newSimulation();
  assert.equal(e.funding(sim, 'F1').slots, 2);
  assert.equal(e.activate(sim, 'H00001', 'F1').code, 'activated');
  const dup = e.activate(sim, 'H00001', 'F1');
  assert.equal(dup.ok, true); assert.equal(dup.code, 'already_activated');
  assert.equal(sim.reserved.F1, 1000, 'reserved exactly once');
  assert.equal(e.rank(sim, 'H00002').offers.length, 1, 'a valid displayed offer can still be tapped');
  assert.equal(e.activate(sim, 'H00002', 'F1').code, 'activated', 'takes the last slot');
  assert.equal(e.funding(sim, 'F1').slots, 0);
  const lost = e.activate(sim, 'H00003', 'F1');
  assert.equal(lost.code, 'redeemed');
  const e2 = mk({ holders: ['H00001', 'H00002', 'H00003', 'H00004'], offers: [{ id: 'F1', merchantId: 'M1', merchant: 'A', budgetCents: 1000 }] });
  const s2 = e2.newSimulation();
  e2.activate(s2, 'H00001', 'F1');
  const race = e2.activate(s2, 'H00002', 'F1');
  assert.deepEqual([race.ok, race.code, race.message], [false, 'unavailable', 'This offer is no longer available.']);
  assert.equal(s2.reserved.F1, 1000);
  assert.equal(e2.openActivations(s2, 'H00001').length, 1, 'existing activation stays');
  assert.equal(e2.openActivations(s2, 'H00002').length, 0);
  assert.deepEqual(e2.cashback('H00002').earnedCents, 0);
  assert.equal(e2.funding(e2.newSimulation(), 'F1').slots, 1, 'reset restores balances');
});

test('missing data is distinguished from zero', () => {
  const e = mk({ offers: [{ id: 'F1', merchantId: 'M1', merchant: 'A' }], complete: false });
  assert.equal(e.cashback('H00001').complete, false);
  assert.equal(eng.cashback('H00001').complete, true);
});

test('the ranker cannot see future purchases, clocks, randomness or the network', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ranker.js'), 'utf8');
  for (const bad of ['Date.now', 'new Date()', 'Math.random', 'fetch(', 'XMLHttpRequest', 'localStorage', 'eval_inputs', 'results.json', 'later']) assert.ok(!src.includes(bad), bad);
  for (const k of ['later', 'cohort', 'spend60']) assert.ok(!(k in snap), k);
});
