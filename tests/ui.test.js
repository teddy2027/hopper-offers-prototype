'use strict';
// Browser tests against the built single file, opened directly from disk with every
// non-file request blocked. Run: node --test tests/ui.test.js (after build.py).
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { chromium } = require('playwright');

const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'hopper-offers.html');
const SHOTS = process.env.SHOTS_DIR || null;
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

async function open(opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, opts));
  const page = await ctx.newPage();
  const external = [], errors = [];
  await ctx.route('**/*', route => {
    if (route.request().url().startsWith('file:')) return route.continue();
    external.push(route.request().url()); return route.abort();
  });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(FILE);
  await page.waitForSelector('#panel-discover .offer');
  return { ctx, page, external, errors };
}
const cardIds = page => page.$$eval('#panel-discover .offer', els => els.map(e => e.dataset.offer));
const engineIds = (page, cid) => page.evaluate(c => window.__hopper.engine.recommend(window.__hopper.sim(), c).offers.map(r => r.offer.id), cid);
const announced = page => page.waitForFunction(() => document.getElementById('announcer').textContent.length > 0).then(() => page.textContent('#announcer'));

test('opens on H00454 offline with replay date, labeled input, examples and reset', async () => {
  const { ctx, page, external, errors } = await open();
  assert.deepEqual(await cardIds(page), ['F1045', 'F1010', 'F1153', 'F1150', 'F1121']);
  assert.equal(await page.textContent('#replay-date'), 'Thu, Oct 15, 2026');
  assert.equal(await page.inputValue('#cid'), 'H00454');
  assert.equal(await page.getAttribute('label[for="cid"]', 'for'), 'cid');
  assert.equal(await page.locator('#chips .chip').count(), 5);
  assert.ok(await page.isVisible('#reset'));
  assert.deepEqual(external, [], 'no network requests');
  assert.deepEqual(errors, []);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'desktop.png'), fullPage: true });
  await ctx.close();
});

test('cards show merchant, cashback, minimum, expiry and the engine reason; no IDs or analytics', async () => {
  const { ctx, page } = await open();
  const reasons = await page.evaluate(() => window.__hopper.engine.recommend(window.__hopper.sim(), 'H00454').offers.map(r => r.reason));
  const cards = await page.$$eval('#panel-discover .offer', els => els.map(e => ({
    text: e.innerText, reason: e.querySelector('.reason-text').textContent, reasons: e.querySelectorAll('.reason').length,
    label: e.querySelector('.plus').getAttribute('aria-label') })));
  assert.deepEqual(cards.map(c => c.reason), reasons);
  assert.equal(cards[0].reason, 'You spent $934.51 on dining in August.');
  for (const c of cards) {
    assert.equal(c.reasons, 1);
    assert.match(c.text, /cash back/);
    assert.match(c.text, /On a purchase of \$\d+\+|On any purchase/);
    assert.match(c.text, /Expires [A-Z][a-z]{2} \d+|Ends (today|tomorrow|in \d days)/);
    assert.doesNotMatch(c.text, /\bF1\d{3}\b|\bH\d{5}\b|\bM\d{3}\b|reserv|budget|pass \d|unseen|incremental|you will|you'll/i);
    assert.match(c.label, /^Activate \$\d+ cash back at .+/);
  }
  assert.match(cards[0].text, /Deli House[\s\S]*\$15[\s\S]*On a purchase of \$40\+[\s\S]*Expires Nov 3/);
  await ctx.close();
});

test('ID input: lowercase with spaces works; invalid IDs never fall back to another customer', async () => {
  const { ctx, page } = await open();
  await page.fill('#cid', '  h03 417 ');
  await page.press('#cid', 'Enter');
  assert.deepEqual(await cardIds(page), ['F1173', 'F1130', 'F1015', 'F1188', 'F1117']);
  assert.equal(await page.inputValue('#cid'), 'H03417');
  for (const bad of ['H99999', 'H4000', 'abc', '']) {
    await page.fill('#cid', bad);
    await page.click('button[type=submit]');
    assert.equal(await page.locator('#panel-discover .offer').count(), 0, bad);
    assert.equal(await page.getAttribute('#cid', 'aria-invalid'), 'true');
    assert.ok((await page.textContent('#cid-error')).length > 5);
    assert.equal(await page.locator('.chip[aria-pressed="true"]').count(), 0);
    assert.match(await page.textContent('#panel-discover'), /No cardholder selected/);
    assert.equal(await page.textContent('#activated-count'), '0');
  }
  await page.fill('#cid', 'h00143'); await page.press('#cid', 'Enter');
  assert.deepEqual(await cardIds(page), ['F1153', 'F1021', 'F1172', 'F1150', 'F1044']);
  assert.equal(await page.getAttribute('#cid', 'aria-invalid'), null);
  await ctx.close();
});

test('all five acceptance IDs render the engine order; a sample of other IDs too', async () => {
  const { ctx, page } = await open();
  const ACC = { H00454: 'F1045 F1010 F1153 F1150 F1121', H00143: 'F1153 F1021 F1172 F1150 F1044', H03417: 'F1173 F1130 F1015 F1188 F1117',
    H00408: 'F1156 F1057 F1117 F1146 F1180', H00763: 'F1057 F1117 F1013 F1142 F1177' };
  for (const [cid, exp] of Object.entries(ACC)) {
    await page.click(`.chip[data-cid="${cid}"]`);
    assert.equal((await cardIds(page)).join(' '), exp, cid);
  }
  for (const n of [1, 2, 999, 1234, 2500, 3999, 4000]) {
    const cid = 'H' + String(n).padStart(5, '0');
    await page.fill('#cid', cid); await page.press('#cid', 'Enter');
    assert.deepEqual(await cardIds(page), await engineIds(page, cid), cid);
  }
  await ctx.close();
});

test('plus: reserves, removes, fills the gap, confirms and moves to Activated; duplicate clicks reserve once', async () => {
  const { ctx, page } = await open();
  const before = await cardIds(page);
  await page.evaluate(() => { const b = document.querySelector('[data-activate="F1045"]'); b.click(); b.click(); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForSelector('#toast:not([hidden])');
  const after = await cardIds(page);
  assert.equal(after.length, 5);
  assert.ok(!after.includes('F1045'));
  assert.deepEqual(after.filter(id => before.includes(id)), before.filter(id => id !== 'F1045'));
  assert.match(await page.textContent('#toast'), /Offer activated.*\$15 cash back at Deli House is reserved for you\. Use your Hopper card by Nov 3/);
  assert.match(await announced(page), /Activated \$15 cash back at Deli House/);
  assert.equal(await page.textContent('#activated-count'), '2');
  const log = await page.evaluate(() => window.__hopper.sim().log.filter(e => e.type === 'activate').length);
  assert.equal(log, 1);
  assert.equal(await page.evaluate(() => window.__hopper.sim().reservedCents.F1045), 1500);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'activated-toast.png') });
  await page.click('#toast [data-goto="activated"]');
  const act = await page.$$eval('#panel-activated .offer', els => els.map(e => ({ id: e.dataset.activated, text: e.innerText })));
  assert.deepEqual(act.map(a => a.id), ['F1187', 'F1045']);
  assert.match(act[0].text, /Ends today/);
  assert.match(act[1].text, /Activated/);
  assert.doesNotMatch(act[1].text, /Ends/);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'activated-tab.png') });
  await ctx.close();
});

test('switching IDs keeps state isolated per customer with a shared campaign balance; reset restores all', async () => {
  const { ctx, page } = await open();
  const avail0 = await page.evaluate(() => window.__hopper.engine.availableCents(window.__hopper.sim(), 'F1153'));
  await page.click('[data-activate="F1153"]');                  // H00454 takes Coastline Hotels
  await page.waitForSelector('#toast:not([hidden])');
  await page.click('.chip[data-cid="H00143"]');
  assert.equal(await page.textContent('#activated-count'), '2'); // H00143's own two prior activations
  assert.ok(!(await page.$$eval('#panel-activated .offer', els => els.map(e => e.dataset.activated))).includes('F1153'));
  assert.equal(await page.evaluate(() => window.__hopper.engine.availableCents(window.__hopper.sim(), 'F1153')), avail0 - 5000);
  await page.click('.chip[data-cid="H00454"]');
  assert.equal(await page.textContent('#activated-count'), '2');
  await page.click('#reset');
  assert.equal(await page.inputValue('#cid'), 'H00454');
  assert.deepEqual(await cardIds(page), ['F1045', 'F1010', 'F1153', 'F1150', 'F1121']);
  assert.equal(await page.textContent('#activated-count'), '1');
  assert.equal(await page.evaluate(() => window.__hopper.engine.availableCents(window.__hopper.sim(), 'F1153')), avail0);
  assert.match(await announced(page), /Reset/);
  await ctx.close();
});

test('refresh keeps order; simulate next visit marks exactly the five as seen and reranks', async () => {
  const { ctx, page } = await open();
  const a = await cardIds(page);
  await page.click('#refresh');
  assert.deepEqual(await cardIds(page), a);
  const stat = async id => Number(await page.textContent('#' + id));
  const unseen0 = await stat('stat-unseen');
  await page.click('#next-visit');
  const b = await cardIds(page);
  assert.equal(b.length, 5);
  assert.ok(b.every(id => !a.includes(id)));
  assert.equal(await stat('stat-unseen'), unseen0 - 5);
  assert.deepEqual(Object.keys(await page.evaluate(() => window.__hopper.sim().customers.H00454.seen)).sort(), a.slice().sort());
  await page.click('#refresh');
  assert.deepEqual(await cardIds(page), b);
  assert.match(await page.textContent('#review'), /visit 2/);
  await ctx.close();
});

test('reviewer panel: counts, exclusions, category dollars per position and benchmark comparison', async () => {
  const { ctx, page } = await open();
  const t = await page.textContent('#review');
  assert.equal(await page.textContent('#stat-live'), '173');
  assert.match(t, /Percentage offers/);
  assert.match(t, /\$934\.51/);
  assert.match(t, /Generic benchmark/);
  assert.match(t, /bank’s current ordering, which is unknown/);
  await page.click('.chip[data-cid="H00763"]');
  assert.match(await page.textContent('#failure-callout'), /F1152 at RailNorth House.*#2.*\$859\.19.*\$300/);
  await page.click('#review-toggle');
  assert.equal(await page.getAttribute('#review-toggle', 'aria-expanded'), 'false');
  assert.ok(await page.isHidden('#review-body'));
  await ctx.close();
});

test('limited inventory, empty state, and activations stay visible when nothing new can be activated', async () => {
  const { ctx, page } = await open();
  await page.click('.chip[data-cid="H03417"]');
  let sawLimited = false, guard = 0;
  while (await page.locator('#panel-discover .plus').count() > 0 && guard++ < 200) {
    if (await page.locator('#limited').count()) sawLimited = true;
    await page.locator('#panel-discover .plus').first().click();
    await page.waitForFunction(() => !document.querySelector('.offer.leaving'));
  }
  assert.ok(sawLimited, 'limited-inventory notice shown when fewer than five remain');
  assert.match(await page.textContent('#panel-discover'), /You’re all caught up/);
  const n = Number(await page.textContent('#activated-count'));
  assert.ok(n > 50, 'activations accumulate: ' + n);
  await page.click('[data-goto="activated"]');
  assert.equal(await page.locator('#panel-activated .offer').count(), n);
  assert.equal(await page.isDisabled('#next-visit'), true);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'empty-state.png') });
  await ctx.close();
});

test('keyboard: visible focus, Enter activates, arrow keys move between tabs', async () => {
  const { ctx, page } = await open();
  await page.focus('[data-activate="F1045"]');
  const outline = await page.$eval('[data-activate="F1045"]', el => getComputedStyle(el).outlineStyle);
  assert.notEqual(outline, 'none');
  await page.keyboard.press('Enter');
  await page.waitForSelector('#toast:not([hidden])');
  const focused = await page.evaluate(() => document.activeElement.getAttribute('aria-label'));
  assert.match(focused, /^Activate /, 'focus lands on the next offer');
  await page.focus('#tab-discover');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.getAttribute('#tab-activated', 'aria-selected'), 'true');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'tab-activated');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.getAttribute('#tab-discover', 'aria-selected'), 'true');
  // Tab order reaches the ID field and quick examples.
  await page.focus('#cid');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Show offers');
  await ctx.close();
});

test('mobile 390 px: no horizontal scroll, cardholder view before reviewer panel', async () => {
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  const phone = await page.locator('#phone').boundingBox();
  const review = await page.locator('#review').boundingBox();
  assert.ok(phone.y < review.y);
  assert.ok(phone.width <= 390);
  await page.locator('[data-activate="F1045"]').tap();
  await page.waitForSelector('#toast:not([hidden])');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'mobile.png'), fullPage: true });
  await page.click('#view-judge');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  await ctx.close();
});

test('How to judge V1: historical result, failure case and live test, separate from offers', async () => {
  const { ctx, page } = await open();
  assert.ok(await page.isHidden('#judge-view'));
  await page.click('#view-judge');
  assert.ok(await page.isHidden('#offers-view'));
  const t = await page.textContent('#judge-view');
  for (const s of ['17.00%', '18.25%', '−1.25 pp', '68 of 400', '73 of 400', 'cannot establish causality', 'RailNorth House', '$859.19', '$300', 'Oct 27',
    'no offer was actually shown', 'longer spend history', '60-day total card spend', 'no-offer holdout', 'iROAS', 'full and timely payment', 'does not reserve 20,000']) {
    assert.ok(t.includes(s), s);
  }
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'judge.png'), fullPage: true });
  await page.click('#inspect-failure');
  assert.ok(await page.isVisible('#offers-view'));
  assert.equal(await page.inputValue('#cid'), 'H00763');
  assert.ok(await page.isVisible('#failure-callout'));
  await ctx.close();
});
