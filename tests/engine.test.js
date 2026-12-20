'use strict';
// Engine tests: run with `node --test tests/` after prepare.py, evaluate.js and tests/oracle.py.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const R = require('../src/ranker.js');

const B = path.join(__dirname, '..', 'build');
const DATA = path.join(__dirname, '..', 'data');
const snap = JSON.parse(fs.readFileSync(path.join(B, 'snapshot.json'), 'utf8'));
const oracle = JSON.parse(fs.readFileSync(path.join(B, 'oracle.json'), 'utf8'));
const results = JSON.parse(fs.readFileSync(path.join(B, 'results.json'), 'utf8'));
const eng = R.createEngine(snap);
const ids = v => v.offers.map(r => r.offer.id);

const ACCEPTANCE = {
  H00454: ['F1045', 'F1010', 'F1153', 'F1150', 'F1121'],
  H00143: ['F1153', 'F1021', 'F1172', 'F1150', 'F1044'],
  H03417: ['F1173', 'F1130', 'F1015', 'F1188', 'F1117'],
  H00408: ['F1156', 'F1057', 'F1117', 'F1146', 'F1180'],
  H00763: ['F1057', 'F1117', 'F1013', 'F1142', 'F1177']
};

// Minimal CSV reader for the raw offers file (quoted fields supported).
function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  const split = line => { const out = []; let cur = '', q = false;
    for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; }
    out.push(cur); return out; };
  const head = split(text[0]);
  return text.slice(1).map(l => Object.fromEntries(split(l).map((v, i) => [head[i], v])));
}
const rawOffers = Object.fromEntries(readCsv(path.join(DATA, 'offers.csv')).map(o => [o.offer_id, o]));

test('acceptance: 25 ranks, terms and exact reasons for the five named cardholders', () => {
  const sim = eng.newSimulation();
  for (const [cid, expected] of Object.entries(ACCEPTANCE)) {
    const v = eng.recommend(sim, cid);
    assert.deepEqual(ids(v), expected, cid);
    v.offers.forEach((r, i) => {
      const raw = rawOffers[r.offer.id];
      assert.equal(r.rank, i + 1);
      assert.equal(r.offer.merchant, raw.merchant_name);
      assert.equal(r.offer.type, raw.reward_type);
      assert.equal(r.offer.value, Number(raw.reward_value));
      assert.equal(r.offer.minSpendCents, Math.round(Number(raw.min_spend) * 100));
      assert.equal(r.offer.end, raw.end_date);
      assert.equal(r.reason, oracle[cid].v1[i][1], `${cid} #${i + 1} reason`);
    });
  }
  // The brief's own reason template, verbatim.
  assert.equal(eng.recommend(sim, 'H00454').offers[0].reason, 'You spent $934.51 on dining in August.');
  assert.deepEqual(eng.recommend(sim, 'H00454').offers.map(r => r.reason), [
    'You spent $934.51 on dining in August.',
    'You spent $692.39 on groceries in August.',
    'You spent $640.44 on travel in August.',
    'You spent $490.68 on online shopping in August.',
    'You spent $446.81 on retail shopping in August.'
  ]);
});

test('all 4,000 IDs match the independent Python oracle (V1 ids, reasons, generic ids)', () => {
  const sim = eng.newSimulation();
  assert.equal(eng.cardholders.length, 4000);
  let checked = 0;
  for (const cid of eng.cardholders) {
    const v = eng.recommend(sim, cid);
    assert.deepEqual(v.offers.map(r => [r.offer.id, r.reason]), oracle[cid].v1.map(x => [x[0], x[1]]), cid);
    assert.deepEqual(ids(eng.recommend(sim, cid, { mode: 'generic' })), oracle[cid].generic, cid + ' generic');
    checked++;
  }
  assert.equal(checked, 4000);
  assert.equal(Object.keys(sim.reservedCents).length, 0, 'ranking never reserves');
});

test('frozen check: every ID gets five distinct, unseen, fundable offers at the same instant', () => {
  const sim = eng.newSimulation();
  for (const cid of eng.cardholders) {
    const v = eng.recommend(sim, cid);
    assert.equal(v.offers.length, 5, cid);
    assert.equal(new Set(v.offers.map(r => r.offer.merchantId)).size, 5);
    for (const r of v.offers) {
      assert.equal(r.group, 'unseen');
      assert.equal(r.offer.type, 'cashback_fixed');
      assert.ok(r.availableCents >= r.offer.value * 100);
      assert.ok(r.offer.start <= '2026-10-15' && '2026-10-15' <= r.offer.end);
    }
  }
});

test('historical evaluation reproduces 68 vs 73 of 400 and the H00763 failure case', () => {
  assert.equal(results.cohort.size, 400);
  assert.equal(results.v1.matched, 68);
  assert.equal(results.v1.rate, 17);
  assert.equal(results.generic.matched, 73);
  assert.equal(results.generic.rate, 18.25);
  assert.equal(results.gapPoints, -1.25);
  const f = results.failureCase;
  assert.equal(f.merchant, 'RailNorth House');
  assert.equal(f.genericRank, 2);
  assert.equal(f.augustCategorySpendCents, 0);
  assert.ok(!f.v1.includes('F1152'));
  assert.deepEqual(f.purchase, { date: '2026-10-26', amountCents: 85919 });
  assert.equal(f.minSpendCents, 30000);
  assert.equal(f.offerEnd, '2026-10-27');
});

test('SHA-256 matches Node crypto, including non-ASCII input', () => {
  for (const s of ['', 'abc', 'H00454|F1045', 'Café|ü|日本', 'x'.repeat(1000)]) {
    assert.equal(R.sha256Hex(s), crypto.createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

test('money and reason formatting', () => {
  assert.equal(R.formatDollars(93451), '$934.51');
  assert.equal(R.formatDollars(102835), '$1,028.35');
  assert.equal(R.formatDollars(120000), '$1,200');
  assert.equal(R.formatDollars(123456789), '$1,234,567.89');
  assert.equal(R.formatDollars(5), '$0.05');
  const o = { category: 'pharmacy', type: 'cashback_fixed', value: 10, minSpendCents: 7500, merchant: 'HealthHub Place' };
  assert.equal(R.reason(o, 250000), 'You spent $2,500 on pharmacy purchases in August.');
  assert.equal(R.reason(o, 0), 'Earn $10 back on a single purchase of $75 or more at HealthHub Place.');
  assert.equal(R.reason({ ...o, minSpendCents: 0 }, 0), 'Earn $10 back on a single purchase at HealthHub Place.');
});

test('ID input: lowercase and spaces accepted; invalid IDs never resolve to another customer', () => {
  assert.deepEqual(eng.normalizeId('  h00 454 '), { ok: true, id: 'H00454' });
  assert.deepEqual(eng.normalizeId('h04000'), { ok: true, id: 'H04000' });
  assert.deepEqual(eng.normalizeId('\tH00001\n'), { ok: true, id: 'H00001' });
  for (const bad of ['', '   ', 'H04001', 'H00000', 'H454', 'H004541', 'X00454', '00454', 'H00454;', 'H0O454', null, undefined]) {
    const r = eng.normalizeId(bad);
    assert.equal(r.ok, false, String(bad));
    assert.equal(r.id, undefined);
    assert.ok(r.error.length > 0);
  }
  assert.throws(() => eng.recommend(eng.newSimulation(), 'H99999'));
  // Every one of the 4,000 IDs round-trips, in lower case with stray spaces.
  for (const cid of eng.cardholders) {
    const messy = ' ' + cid.toLowerCase().slice(0, 3) + ' ' + cid.toLowerCase().slice(3) + ' ';
    assert.equal(eng.normalizeId(messy).id, cid);
  }
});

test('refresh with no new activity keeps the same order', () => {
  const sim = eng.newSimulation();
  for (const cid of Object.keys(ACCEPTANCE)) {
    const a = eng.recommend(sim, cid), b = eng.recommend(sim, cid);
    assert.deepEqual(ids(a), ids(b));
    assert.deepEqual(a.offers.map(r => r.reason), b.offers.map(r => r.reason));
  }
});

test('simulate next visit marks exactly the displayed five as seen, then unseen offers come first', () => {
  const sim = eng.newSimulation();
  const first = ids(eng.recommend(sim, 'H00454'));
  eng.markSeen(sim, 'H00454', first);
  const second = eng.recommend(sim, 'H00454');
  assert.equal(second.offers.length, 5);
  assert.ok(second.offers.every(r => r.group === 'unseen'));
  assert.ok(ids(second).every(id => !first.includes(id)));
  assert.deepEqual(Object.keys(sim.customers.H00454.seen).sort(), first.slice().sort());
  // Isolation: another cardholder is unaffected.
  assert.deepEqual(ids(eng.recommend(sim, 'H00143')), ACCEPTANCE.H00143);
});

test('real data: redemption excludes even when reward_paid is zero; prior activation goes to Activated', () => {
  const ev = readCsv(path.join(DATA, 'offer_events.csv'));
  const live = new Set(snap.offers.filter(o => o.start <= '2026-10-15' && '2026-10-15' <= o.end).map(o => o.id));
  const zero = ev.find(e => e.redeemed_date && e.redeemed_date < '2026-10-15' && Number(e.reward_paid) === 0 && live.has(e.offer_id));
  assert.ok(zero, 'fixture row exists');
  const v = eng.recommend(eng.newSimulation(), zero.cardholder_id);
  assert.ok(!ids(v).includes(zero.offer_id));
  assert.ok(!v.activated.some(a => a.offer.id === zero.offer_id));
  // H00454 activated F1187 before replay; it ends on the replay date.
  const h = eng.recommend(eng.newSimulation(), 'H00454');
  assert.deepEqual(h.activated.map(a => [a.offer.id, a.daysLeft, a.endingSoon]), [['F1187', 0, true]]);
  // H00408 has five; sorted by end date then offer id.
  const a = eng.recommend(eng.newSimulation(), 'H00408').activated;
  assert.equal(a.length, 5);
  for (let i = 1; i < a.length; i++) {
    assert.ok(a[i - 1].offer.end < a[i].offer.end || (a[i - 1].offer.end === a[i].offer.end && a[i - 1].offer.id < a[i].offer.id));
  }
});

test('real data: overcommitted fixed offers are excluded, never shown as fundable', () => {
  const sim = eng.newSimulation();
  for (const id of ['F1039', 'F1063', 'F1124', 'F1151']) {
    assert.ok(eng.availableCents(sim, id) < eng.offer(id).value * 100, id);
    assert.equal(eng.activate(sim, 'H00001', id).code, 'unfunded');
  }
  assert.equal(Object.keys(sim.reservedCents).length, 0);
});

// ---------- Synthetic snapshots for edge cases ----------
const EPOCH = '2026-01-01';
const dayNum = iso => R.isoToDayNumber(iso) - R.isoToDayNumber(EPOCH);
function mk({ offers, events = {}, spend, holders = ['H00001', 'H00002'] }) {
  const categories = ['dining', 'grocery', 'travel'];
  return R.createEngine({
    replayDate: '2026-10-15', epoch: EPOCH, spendWindow: ['2026-08-02', '2026-08-31'], categories,
    cardholders: holders,
    offers: offers.map(o => Object.assign({ type: 'cashback_fixed', value: 10, minSpendCents: 2500, start: '2026-10-01', end: '2026-11-30', budgetCents: 100000 }, o)),
    events, spend: spend || holders.map(() => [0, 0, 0])
  });
}

test('no history: terms-only reason, ordered by tie digest then offer id', () => {
  const e = mk({ offers: [
    { id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining' },
    { id: 'F2', merchantId: 'M2', merchant: 'B', category: 'grocery', minSpendCents: 0 },
    { id: 'F3', merchantId: 'M3', merchant: 'C', category: 'travel' }] });
  const v = e.recommend(e.newSimulation(), 'H00001');
  const expected = ['F1', 'F2', 'F3'].sort((a, b) => {
    const ha = R.sha256Hex('H00001|' + a), hb = R.sha256Hex('H00001|' + b);
    return ha < hb ? -1 : ha > hb ? 1 : 0;
  });
  assert.deepEqual(ids(v), expected);
  assert.equal(v.offers.find(r => r.offer.id === 'F2').reason, 'Earn $10 back on a single purchase at B.');
  assert.equal(v.offers.find(r => r.offer.id === 'F1').reason, 'Earn $10 back on a single purchase of $25 or more at A.');
  assert.ok(v.offers.every(r => !/spent|love|will|save more|extra/i.test(r.reason)));
});

test('fewer than five eligible merchants: returns what exists, never weakens rules', () => {
  const e = mk({ offers: [
    { id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining' },
    { id: 'F2', merchantId: 'M1', merchant: 'A', category: 'dining' },          // same merchant
    { id: 'F3', merchantId: 'M2', merchant: 'B', category: 'grocery' },
    { id: 'F4', merchantId: 'M3', merchant: 'C', category: 'travel', type: 'cashback_percent' }, // never reservable
    { id: 'F5', merchantId: 'M4', merchant: 'D', category: 'travel', budgetCents: 999 },          // underfunded
    { id: 'F6', merchantId: 'M5', merchant: 'E', category: 'travel', end: '2026-10-14' }],        // ended
    spend: [[500, 100, 0], [0, 0, 0]] });
  const v = e.recommend(e.newSimulation(), 'H00001');
  assert.deepEqual(ids(v).length, 2);
  assert.equal(new Set(v.offers.map(r => r.offer.merchantId)).size, 2);
  assert.equal(v.counts.live, 5);
  assert.equal(v.exclusions.percent, 1);
  assert.equal(v.exclusions.unfunded, 1);
  assert.equal(v.exclusions.notLive, 1);
});

test('group precedence: every unseen offer outranks a seen one, whatever the spend', () => {
  const e = mk({
    offers: [
      { id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining' },
      { id: 'F2', merchantId: 'M2', merchant: 'B', category: 'travel' },
      { id: 'F3', merchantId: 'M3', merchant: 'C', category: 'grocery' }],
    events: { H00001: [[0, dayNum('2026-10-01'), -1, -1]] },
    spend: [[900000, 100, 0], [0, 0, 0]] });
  const v = e.recommend(e.newSimulation(), 'H00001');
  assert.deepEqual(v.offers.map(r => [r.offer.id, r.group]), [['F3', 'unseen'], ['F2', 'unseen'], ['F1', 'seen']]);
});

test('category rotation: each available category gets a turn before any repeats', () => {
  const e = mk({
    offers: [
      { id: 'F1', merchantId: 'M1', merchant: 'G1', category: 'grocery' },
      { id: 'F2', merchantId: 'M2', merchant: 'G2', category: 'grocery' },
      { id: 'F3', merchantId: 'M3', merchant: 'G3', category: 'grocery' },
      { id: 'F4', merchantId: 'M4', merchant: 'D1', category: 'dining' },
      { id: 'F5', merchantId: 'M5', merchant: 'T1', category: 'travel' }],
    spend: [[200, 900, 0], [0, 0, 0]] });
  const v = e.recommend(e.newSimulation(), 'H00001');
  assert.deepEqual(v.offers.map(r => [r.offer.category, r.pass]),
    [['grocery', 1], ['dining', 1], ['travel', 1], ['grocery', 2], ['grocery', 3]]);
});

test('events count only if strictly before the replay date; blank or later do not', () => {
  const e = mk({
    offers: [
      { id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining' },
      { id: 'F2', merchantId: 'M2', merchant: 'B', category: 'grocery' }],
    events: { H00001: [[0, dayNum('2026-10-15'), dayNum('2026-10-15'), -1], [1, dayNum('2026-10-14'), dayNum('2026-10-20'), -1]] } });
  const v = e.recommend(e.newSimulation(), 'H00001');
  const byId = Object.fromEntries(v.offers.map(r => [r.offer.id, r.group]));
  assert.deepEqual(byId, { F1: 'unseen', F2: 'seen' });
  assert.equal(v.activated.length, 0);
  assert.equal(e.committedCents('F1'), 0);
});

test('funding: one commitment per unique prior activation, redeemed included; last funded slot; duplicate clicks', () => {
  const e = mk({
    holders: ['H00001', 'H00002', 'H00003', 'H00004'],
    offers: [{ id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining', budgetCents: 3000 }], // 3 rewards
    events: {
      H00003: [[0, dayNum('2026-09-01'), dayNum('2026-09-02'), dayNum('2026-09-10')]], // redeemed: still committed
      H00004: [[0, dayNum('2026-09-01'), dayNum('2026-09-03'), -1]]
    } });
  assert.equal(e.committedCents('F1'), 2000);
  const sim = e.newSimulation();
  assert.equal(e.availableCents(sim, 'F1'), 1000);                 // exactly one slot left
  assert.deepEqual(ids(e.recommend(sim, 'H00001')), ['F1']);
  assert.deepEqual(ids(e.recommend(sim, 'H00002')), ['F1']);
  const first = e.activate(sim, 'H00001', 'F1');
  assert.equal(first.ok, true);
  assert.equal(first.reservedCents, 1000);
  assert.equal(e.activate(sim, 'H00001', 'F1').code, 'already_activated'); // duplicate click
  assert.equal(sim.reservedCents.F1, 1000, 'reserved once');
  assert.equal(e.availableCents(sim, 'F1'), 0);
  assert.deepEqual(ids(e.recommend(sim, 'H00002')), [], 'shared balance: gone for everyone else');
  assert.equal(e.activate(sim, 'H00002', 'F1').code, 'unfunded');
  assert.equal(e.recommend(sim, 'H00002').activated.length, 0, 'isolated by customer');
  assert.deepEqual(e.recommend(sim, 'H00001').activated.map(a => [a.offer.id, a.source]), [['F1', 'simulated']]);
  assert.equal(e.recommend(sim, 'H00003').activated.length, 0, 'redeemed is not shown as activated');
  assert.equal(e.recommend(sim, 'H00004').activated.length, 1, 'existing activation stays visible with no funds left');
  // Reset: a fresh simulation restores every balance and customer state.
  const fresh = e.newSimulation();
  assert.equal(e.availableCents(fresh, 'F1'), 1000);
  assert.deepEqual(ids(e.recommend(fresh, 'H00002')), ['F1']);
});

test('funding: a duplicated event row for the same cardholder and offer commits once', () => {
  const e = mk({
    offers: [{ id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining', budgetCents: 2000 }],
    events: { H00002: [[0, dayNum('2026-09-01'), dayNum('2026-09-02'), -1], [0, dayNum('2026-09-01'), dayNum('2026-09-05'), -1]] } });
  assert.equal(e.committedCents('F1'), 1000);
  assert.deepEqual(ids(e.recommend(e.newSimulation(), 'H00001')), ['F1']);
});

test('activation fills the gap and orders Activated by expiry with a seven-day flag', () => {
  const sim = eng.newSimulation();
  const before = ids(eng.recommend(sim, 'H03417'));
  assert.equal(before[0], 'F1173'); // ends Oct 20: five days left
  const r = eng.activate(sim, 'H03417', 'F1173');
  assert.ok(r.ok);
  const after = eng.recommend(sim, 'H03417');
  assert.equal(after.offers.length, 5);
  assert.ok(!ids(after).includes('F1173'));
  assert.deepEqual(ids(after).slice(0, 4).filter(id => before.includes(id)).length >= 3, true);
  const act = after.activated.map(a => [a.offer.id, a.daysLeft, a.endingSoon]);
  assert.deepEqual(act[0], ['F1187', 0, true]);
  assert.ok(act.some(a => a[0] === 'F1173' && a[1] === 5 && a[2] === true));
  for (let i = 1; i < after.activated.length; i++) assert.ok(after.activated[i - 1].offer.endDay <= after.activated[i].offer.endDay);
  // Seven-day boundary: 6 days flagged, 7 not.
  const e = mk({ offers: [
    { id: 'F1', merchantId: 'M1', merchant: 'A', category: 'dining', end: '2026-10-21' },
    { id: 'F2', merchantId: 'M2', merchant: 'B', category: 'grocery', end: '2026-10-22' }] });
  const s = e.newSimulation();
  e.activate(s, 'H00001', 'F2'); e.activate(s, 'H00001', 'F1');
  assert.deepEqual(e.recommend(s, 'H00001').activated.map(a => [a.offer.id, a.daysLeft, a.endingSoon]),
    [['F1', 6, true], ['F2', 7, false]]);
});

test('percentage offers are never reservable and never shown in discovery', () => {
  const sim = eng.newSimulation();
  const pct = snap.offers.find(o => o.type === 'cashback_percent' && o.start <= '2026-10-15' && '2026-10-15' <= o.end);
  assert.equal(eng.activate(sim, 'H00001', pct.id).code, 'unfunded');
  for (const cid of eng.cardholders.slice(0, 500)) {
    assert.ok(eng.recommend(sim, cid).offers.every(r => r.offer.type === 'cashback_fixed'));
  }
});

test('the ranker never reads outcome data and has no clock, randomness or network', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'ranker.js'), 'utf8');
  for (const bad of ['Date.now', 'new Date()', 'Math.random', 'fetch(', 'XMLHttpRequest', 'localStorage', 'outcomes', 'results.json', 'expected.json', 'top_five']) {
    assert.ok(!src.includes(bad), bad);
  }
  assert.ok(!('purchases' in snap) && !('cohort' in snap));
});
