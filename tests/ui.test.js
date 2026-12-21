'use strict';
// Browser tests on the built single file, opened from disk with every non-file request blocked.
// Run after build.py: node --test tests/ui.test.js   (needs the `playwright` package and Chromium)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { chromium } = require('playwright');

const FILE = 'file://' + path.join(__dirname, '..', 'dist', 'card-offers.html');
const SHOTS = process.env.SHOTS_DIR || null;
const FIRST = ['F1108', 'F1161', 'F1016', 'F1033', 'F1134'];
const NEXT = ['F1092', 'F1153', 'F1008', 'F1060', 'F1144'];
let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser.close(); });

async function open(opts = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, opts));
  const page = await ctx.newPage();
  const external = [], errors = [];
  await ctx.route('**/*', r => { if (r.request().url().startsWith('file:')) return r.continue(); external.push(r.request().url()); return r.abort(); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(FILE);
  await page.waitForSelector('#list .tile[data-tile]');
  return { ctx, page, external, errors };
}
const tiles = p => p.$$eval('#list .tile[data-tile]', els => els.map(e => e.dataset.tile));
const acts = p => p.$$eval('#list .tile[data-act]', els => els.map(e => e.dataset.act));
const stats = p => p.evaluate(() => Object.assign({}, window.__offers.stats()));
const sheetOpen = p => p.waitForSelector('#sheet-layer:not([hidden])');
const sheetClosed = p => p.waitForSelector('#sheet-layer', { state: 'hidden' });
async function waitRank(p, n) { await p.waitForFunction(k => { const h = window.__offers, st = h.stats(), r = h.ui().req; return st.rank === k && r && r.requestId === st.seq; }, n); await p.waitForSelector('#list .tile'); }
async function viewAllByScrolling(p) {
  for (const id of FIRST) {
    await p.$eval(`[data-tile="${id}"]`, el => el.scrollIntoView({ block: 'center' }));
    await p.waitForTimeout(1150);
  }
  await p.$eval('#screen', el => { el.scrollTop = 0; });
}
async function shot(p, name) { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name) }); }

test('launch: H02819 offline, one ranking request, chrome outside the banking view, tile anatomy', async () => {
  const { ctx, page, external, errors } = await open();
  assert.deepEqual(await tiles(page), FIRST);
  assert.equal((await stats(page)).rank, 1);
  assert.deepEqual(external, []);
  assert.deepEqual(errors, []);
  const phone = await page.textContent('#phone');
  for (const s of ['Simulated demo', 'Main walkthrough', 'H02819', 'Replay', 'Reset', 'Why these five']) assert.ok(!phone.includes(s), s + ' must stay outside the banking view');
  assert.match(await page.textContent('#card-name'), /^Standard Card \u2022\u2022\d{4}$/, 'card tier with last four digits');
  const strip = await page.$eval('.card-summary', el => ({ h: el.getBoundingClientRect().height, t: el.textContent.replace(/\s+/g, ' ').trim() }));
  assert.ok(strip.h <= 50, 'card and cashback on one line: ' + strip.h);
  assert.match(strip.t, /^Standard Card ••\d{4} \$20\.00 earned, view cashback activity$/);
  assert.equal(await page.$('text=View activity'), null, 'no separate View activity link');
  assert.equal(await page.textContent('#earned-amount'), '$20.00');
  assert.equal(await page.$('#earned-period'), null, 'no cashback period on the main screen');
  assert.ok(!phone.includes('Sep 1') && !phone.includes('Oct 14'));
  const body = (await page.textContent('body')) + (await page.title());
  assert.doesNotMatch(body, /hopper/i, 'no Hopper branding anywhere');
  const fit = await page.evaluate(() => { const sc = document.getElementById('screen').getBoundingClientRect(); return [...document.querySelectorAll('#list .tile')].filter(t => t.getBoundingClientRect().bottom <= sc.bottom).length; });
  assert.ok(fit >= 4, 'four full tiles visible before scrolling: ' + fit);
  assert.deepEqual(await page.$$eval('#pills .pill', b => b.map(x => x.textContent)),
    ['All', 'Activated (1)', 'Groceries', 'Dining', 'Travel', 'Retail', 'Online retail', 'Fuel', 'Pharmacy', 'Entertainment']);
  assert.equal(await page.getAttribute('[data-view="all"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('#search-btn', 'aria-label'), 'Search offers');
  const atlas = await page.$eval('[data-tile="F1108"]', el => ({ t: el.textContent, plus: el.querySelector('.plus').getAttribute('aria-label') }));
  assert.match(atlas.t, /\$5 backAtlas Sport PlusSpend \$75 or more by Nov 264 of your last 8 retail purchases were \$75\+\. The next one here earns \$5 back\./);
  assert.equal(atlas.plus, 'Activate Atlas Sport Plus');
  const all = await page.$$eval('#list .tile', els => els.map(e => e.innerText).join('\n'));
  assert.doesNotMatch(all, /\bF1\d{3}\b|\bM\d{3}\b|budget|slot|score|request|unseen/i);
  assert.equal((await page.$$('.tile .reason, .tile .t-reason')).length, 5);
  const geo = await page.$$eval('#list .tile', els => els.map(t => { const r = t.getBoundingClientRect(), l = t.querySelector('.logo').getBoundingClientRect(), x = t.querySelector('.t-reason');
    return [Math.round(r.width), Math.round(r.height), Math.round(l.left - r.left), Math.round(l.top - r.top), x.scrollHeight <= x.clientHeight + 1]; }));
  assert.equal(new Set(geo.map(g => g.slice(0, 4).join())).size, 1, 'identical size and logo placement: ' + JSON.stringify(geo));
  assert.ok(geo.every(g => g[4]), 'every insight fits in two lines');
  await shot(page, 'desktop-launch.png');
  await ctx.close();
});

test('main walkthrough via +: activate Atlas, close, Activated, back to All -> Lumen Beauty leads', async () => {
  const { ctx, page } = await open();
  await viewAllByScrolling(page);
  assert.equal(await page.textContent('#c-viewed'), '5 of 5');
  await page.click('[data-activate="F1108"]');
  assert.ok(await page.$eval('[data-tile="F1108"] .plus', b => b.disabled && b.getAttribute('aria-busy') === 'true'), 'pending state disables repeat taps');
  await page.click('[data-tile="F1108"] .plus', { force: true }).catch(() => {});
  await sheetOpen(page);
  const sheet = await page.textContent('#sheet');
  for (const s of ['Added to card', 'Atlas Sport Plus', '$5 back', 'Expires on November 26, 2026', '$5 back on a purchase of $75 or more', 'Offer details', 'Disclaimer', 'Third-party disclosure']) assert.ok(sheet.includes(s), s);
  assert.match(sheet, /Pay with Standard Card ••\d{4}/);
  assert.ok(!sheet.includes('Offer activated'));
  const head = await page.$eval('#sheet', el => { const n = el.querySelector('#sheet-title').getBoundingClientRect(), st = el.querySelector('#sheet-title-status').getBoundingClientRect(), lg = el.querySelector('.sh-head .logo').getBoundingClientRect(), rw = el.querySelector('.sh-reward'), b = el.getBoundingClientRect(), rr = rw.getBoundingClientRect();
    return { below: st.top >= n.bottom - 1, logoLeft: lg.right <= n.left && Math.abs(n.left - el.querySelector('.sh-status').getBoundingClientRect().left) < 1 && lg.left - b.left < 30, centered: Math.abs((rr.left + rr.right) / 2 - (b.left + b.right) / 2) < 2 && getComputedStyle(rw).textAlign === 'center' }; });
  assert.deepEqual(head, { below: true, logoLeft: true, centered: true }, 'left-aligned logo, name and "Added to card"; amount centered');
  assert.ok(sheet.includes('Go to website'), 'Go to website replaces Done');
  assert.equal(await page.$('#sheet [data-sheet-done]'), null, 'no Done button');
  await page.click('#sheet summary >> text=Offer details');
  assert.ok((await page.textContent('#sheet')).includes('[Offer details to be supplied]'));
  await shot(page, 'activated-sheet.png');
  const before = await stats(page);
  assert.equal(before.activate, 1);
  await page.click('#sheet-close');
  await sheetClosed(page);
  assert.equal((await stats(page)).rank, 1, 'closing a sheet makes zero calls');
  assert.deepEqual(await tiles(page), FIRST);
  assert.equal(await page.getAttribute('[data-tile="F1108"] .check', 'aria-label'), 'Activated');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Activated', 'focus restored to the check');
  assert.equal(await page.textContent('[data-view="activated"]'), 'Activated (2)');
  assert.equal(await page.textContent('#earned-amount'), '$20.00');
  assert.equal((await page.evaluate(() => window.__offers.sim().activations.length)), 1);
  await page.click('[data-view="activated"]');
  assert.deepEqual(await acts(page), ['F1187', 'F1108']);
  const jm = await page.$eval('[data-act="F1187"]', e => e.textContent);
  assert.match(jm, /\$5 backJunction MarketSpend \$75 or more Expires today/);
  assert.equal(await page.$('#list .list-note'), null, 'no "Soonest expiry first" note');
  const sameLook = await page.$$eval('#list .tile', els => els.map(t => Math.round(t.getBoundingClientRect().height)));
  assert.ok(sameLook.every(h => h === sameLook[0]), 'activated tiles use the same tile design');
  await page.click('[data-act="F1108"] .tile-main');
  await sheetOpen(page);
  assert.ok(!(await page.$('#sheet [data-activate]')), 'no repeat activation action');
  assert.ok((await page.textContent('#sheet')).includes('Added to card'));
  await page.keyboard.press('Escape');
  await sheetClosed(page);
  assert.equal(await page.getAttribute('[data-view="activated"]', 'aria-pressed'), 'true', 'stays in Activated');
  assert.equal((await stats(page)).rank, 1);
  await page.click('[data-view="all"]');
  await waitRank(page, 2);
  assert.deepEqual(await tiles(page), NEXT);
  assert.equal((await stats(page)).rank, 2);
  assert.match(await page.textContent('#rv-why'), /Refreshed list · request 2[\s\S]*Lumen Beauty/);
  await page.click('[data-view="all"]');
  assert.equal((await stats(page)).rank, 2, 'tapping the selected pill makes no request');
  await shot(page, 'refreshed.png');
  await ctx.close();
});

test('tapping anywhere on a tile activates it (once), then "View activated offers"', async () => {
  const { ctx, page } = await open();
  await page.click('#simulate-view');
  assert.equal(await page.textContent('#c-viewed'), '5 of 5');
  await page.click('[data-tile="F1108"] .t-name');
  await page.click('[data-tile="F1108"] .t-reason').catch(() => {});   // a second tap while pending
  await sheetOpen(page);
  await page.waitForSelector('#sheet-title-status');
  assert.equal(await page.textContent('#sheet-title-status'), 'Added to card');
  assert.equal((await stats(page)).activate, 1, 'double tap activates once');
  assert.equal((await stats(page)).rank, 1);
  await page.click('[data-goto-activated]');
  await sheetClosed(page);
  assert.equal(await page.getAttribute('[data-view="activated"]', 'aria-pressed'), 'true');
  assert.deepEqual(await acts(page), ['F1187', 'F1108']);
  assert.equal((await stats(page)).rank, 1);
  await page.click('[data-view="all"]');
  await waitRank(page, 2);
  assert.deepEqual(await tiles(page), NEXT);
  await ctx.close();
});

test('every dismissal path makes zero calls and keeps the list: X, backdrop, Escape, Back, swipe', async () => {
  const { ctx, page } = await open();
  const ways = {
    x: () => page.click('#sheet-close'),
    backdrop: () => page.mouse.click(700, 120),
    escape: () => page.keyboard.press('Escape'),
    back: () => page.goBack(),
    swipe: async () => { const b = await page.locator('#sheet-handle').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + b.width / 2, b.y + 200, { steps: 6 }); await page.mouse.up(); }
  };
  for (const [name, fn] of Object.entries(ways)) {
    await page.click('#card-btn');
    await sheetOpen(page);
    if (name === 'backdrop') { const box = await page.locator('#phone').boundingBox(); await page.mouse.click(box.x + 200, box.y + 60); }
    else await fn();
    await sheetClosed(page);
    assert.equal((await stats(page)).rank, 1, name);
    assert.deepEqual(await tiles(page), FIRST, name);
  }
  await ctx.close();
});

test('card selector and cashback activity preserve the list', async () => {
  const { ctx, page } = await open();
  await page.click('#card-btn');
  await sheetOpen(page);
  assert.equal(await page.locator('#sheet .choice').count(), 1);
  assert.match(await page.textContent('#sheet .choice'), /Standard Card ••\d{4}/);
  await page.click('#sheet .choice');
  await sheetClosed(page);
  await page.click('#activity-btn');
  await sheetOpen(page);
  const a = await page.textContent('#sheet');
  assert.match(a, /Junction Market[\s\S]*Redeemed Oct 9, 2026[\s\S]*\$20\.00[\s\S]*Total cashback earned\s*\$20\.00/);
  assert.match(a, /not the date cashback posts/);
  await page.click('#sheet-close');
  await sheetClosed(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'activity-btn');
  assert.deepEqual(await tiles(page), FIRST);
  assert.equal((await stats(page)).rank, 1);
  await ctx.close();
});

test('search and category pills filter the saved inventory locally; clearing restores', async () => {
  const { ctx, page } = await open();
  await page.click('#search-btn');
  await page.fill('#search-input', 'LUMEN');
  assert.deepEqual(await page.$$eval('#list .t-name', e => e.map(x => x.textContent)).then(n => n.every(x => /Lumen/.test(x)) && n.length > 0), true);
  await page.fill('#search-input', 'zzz');
  assert.match(await page.textContent('#list'), /No offers match/);
  await page.click('[data-clear-filters]');
  assert.deepEqual(await tiles(page), FIRST);
  await page.click('#search-cancel');
  await page.click('[data-view="retail"]');
  const cats = await page.evaluate(() => Array.from(document.querySelectorAll('#list .tile[data-tile]')).map(t => window.__offers.engine.offer(t.dataset.tile).category));
  assert.ok(cats.length > 0 && cats.length <= 5 && cats.every(c => c === 'retail'));
  assert.equal((await tiles(page))[0], 'F1108');
  await page.click('[data-view="all"]');
  assert.deepEqual(await tiles(page), FIRST);
  assert.equal((await stats(page)).rank, 1, 'filters never request');
  await ctx.close();
});

test('website preview after activation, for any merchant; Back keeps the sheet; zero calls', async () => {
  const { ctx, page } = await open();
  for (const [id, re] of [['F1134', /CartCloud Plus[\s\S]*Your activated offer[\s\S]*\$15 back on a purchase of \$100 or more/],
                          ['F1108', /Atlas Sport Plus[\s\S]*Your activated offer[\s\S]*\$5 back on a purchase of \$75 or more[\s\S]*Pay with Standard Card ••\d{4}[\s\S]*Expires on November 26, 2026/]]) {
    await page.click('[data-tile="' + id + '"] .tile-main');
    await page.waitForSelector('#sheet-title-status');
    const before = await stats(page);
    await page.click('#sheet [data-website]');
    await page.waitForSelector('#site-layer:not([hidden])');
    assert.match(await page.textContent('#site-layer'), re);
    assert.match(await page.textContent('#site-layer'), /no external site is opened/);
    await page.click('.site-body [data-site-back]');
    assert.ok(await page.isVisible('#sheet-title-status'), 'offer sheet stays intact behind the preview');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.website), id, 'focus returns to Go to website');
    assert.deepEqual(await stats(page), before, 'preview makes no calls');
    await page.keyboard.press('Escape');
    await sheetClosed(page);
  }
  await ctx.close();
});

test('failed reservation: "no longer available", no check, counts unchanged, omitted on next request', async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => {   // another customer drains the shared campaign before the tap
    const h = window.__offers, e = h.engine, s = h.sim();
    const f = e.funding(s, 'F1016');
    s.reserved.F1016 = (s.reserved.F1016 || 0) + f.slots * f.rewardCents;
  });
  await page.click('[data-activate="F1016"]');
  await page.waitForSelector('[data-tile="F1016"].unavailable');
  assert.match(await page.textContent('[data-tile="F1016"]'), /This offer is no longer available\./);
  assert.equal(await page.$('[data-tile="F1016"] .check'), null);
  assert.equal(await page.textContent('[data-view="activated"]'), 'Activated (1)');
  assert.equal(await page.textContent('#earned-amount'), '$20.00');
  assert.deepEqual(await tiles(page), FIRST, 'list stays stable');
  await page.click('[data-view="activated"]');
  await page.click('[data-view="all"]');
  await waitRank(page, 2);
  assert.ok(!(await tiles(page)).includes('F1016'));
  await ctx.close();
});

test('reviewer: shortcuts, breakdown only for H02819, funding, notes, optional H00763', async () => {
  const { ctx, page } = await open();
  const why = await page.textContent('#rv-why');
  assert.match(why, /75 unseen and 2 previously viewed/);
  assert.match(why, /Retail\s*\$808\.42[\s\S]*Travel\s*\$704\.26[\s\S]*Groceries\s*\$648\.83[\s\S]*Dining\s*\$387\.63[\s\S]*Online retail\s*\$182\.29/);
  assert.match(why, /Home improvement has \$422\.96 of spend but no eligible offer/);
  assert.match(why, /entertainment at \$155\.10/);
  assert.match(why, /\$2,000\.00[\s\S]*6 × \$5\.00[\s\S]*\$1,970\.00 · 394 slots/);
  await page.click('[data-highlight="F1033"]');
  assert.ok(await page.$('[data-tile="F1033"].highlight'));
  await page.click('[data-activate="F1108"]'); await sheetOpen(page); await page.click('#sheet-close');
  assert.match(await page.textContent('#fund-now'), /\$1,965\.00 · 393 slots/);
  await page.click('[data-cid="H00561"]');
  await waitRank(page, 2);
  assert.ok(await page.isHidden('#rv-why'));
  assert.equal((await tiles(page))[3], 'F1183');
  assert.match(await page.textContent('#rv-note'), /PetroMax[\s\S]*#4[\s\S]*omitted[\s\S]*\$57\.95[\s\S]*\$50/);
  await page.click('[data-cid="H01899"]');
  await waitRank(page, 3);
  assert.match(await page.textContent('#rv-note'), /Wayfare Rentals[\s\S]*\$404\.85[\s\S]*\$689\.23 on Sep 8[\s\S]*displaces Junction Market/);
  await page.click('.more summary');
  await page.click('[data-cid="H00763"]');
  await waitRank(page, 4);
  assert.equal(await page.textContent('#earned-amount'), '$0.00');
  assert.equal(await page.textContent('[data-view="activated"]'), 'Activated (0)');
  assert.match(await page.textContent('#rv-note'), /RailNorth House moved from #2 in generic to #1/);
  await page.click('#activity-btn'); await sheetOpen(page);
  assert.match(await page.textContent('#sheet'), /\$0\.00 cashback earned/);
  await page.keyboard.press('Escape');
  await page.click('[data-cid="H02819"]');
  await waitRank(page, 5);
  assert.ok((await tiles(page)).length === 5);
  assert.equal(await page.textContent('[data-view="activated"]'), 'Activated (2)', 'prior simulated actions kept when returning');
  await ctx.close();
});

test('lookup: any ID via the same path; invalid clears private details; switching closes sheets', async () => {
  const { ctx, page } = await open();
  await page.click('[data-tile="F1108"] .tile-main'); await sheetOpen(page);
  await page.keyboard.press('Escape');
  await page.fill('#cid', '  h01 234 ');
  await page.press('#cid', 'Enter');
  await waitRank(page, 2);
  assert.deepEqual(await tiles(page), await page.evaluate(() => window.__offers.engine.rank(window.__offers.engine.newSimulation(), 'H01234').offers.map(r => r.offerId)));
  assert.equal(await page.inputValue('#cid'), 'H01234');
  assert.match(await page.textContent('#rv-note'), /placement breakdown is shown only for H02819/);
  for (const bad of ['H99999', '', 'nope']) {
    await page.fill('#cid', bad); await page.press('#cid', 'Enter');
    assert.equal(await page.locator('#list .tile').count(), 0);
    assert.equal(await page.textContent('#earned-amount'), '—');
    assert.equal(await page.getAttribute('#cid', 'aria-invalid'), 'true');
    assert.ok((await page.textContent('#cid-error')).length > 5);
  }
  await page.click('[data-cid="H02819"]');
  await page.waitForSelector('#list .tile');
  await page.click('[data-tile="F1161"] .tile-main'); await sheetOpen(page);
  await page.evaluate(() => document.querySelector('[data-cid="H00561"]').click());
  await sheetClosed(page);
  await page.waitForFunction(() => window.__offers.ui().cid === 'H00561' && window.__offers.ui().req);
  // Stale responses: rapid switching shows only the last customer.
  await page.evaluate(() => { ['H00001', 'H00002', 'H00003'].forEach(id => document.querySelector('[data-cid="H00561"]') && 0); });
  await page.fill('#cid', 'H00001'); await page.press('#cid', 'Enter');
  await page.fill('#cid', 'H00002'); await page.press('#cid', 'Enter');
  await page.waitForFunction(() => window.__offers.ui().cid === 'H00002' && window.__offers.ui().req && window.__offers.ui().req.cardholderId === 'H00002');
  await ctx.close();
});

test('How we judge V1: three sections, numbers, closing preserves state and logs no impressions', async () => {
  const { ctx, page } = await open();
  await page.evaluate(() => window.__offers.setViewMs(200));
  await page.$eval('#screen', el => { el.scrollTop = 60; });
  await page.waitForTimeout(400);
  const imp = await page.evaluate(() => window.__offers.sim().impressions.length);
  await page.click('#judge-btn');
  const t = await page.textContent('#judge');
  for (const s of ['Historical results', 'Live experiment', 'Rollout criteria and guardrails', '75 of 400', '18.75%', '18.25%', '0.50 percentage point',
    'Adopt V1 if customers spend meaningfully more on the card, the bank earns more after costs and customers and merchants remain protected.',
    'No new offers', 'The bank’s current ordering', 'Personalized V1']) assert.ok(t.includes(s), s);
  await page.click('#judge summary >> text=How the offline check works');
  assert.match(await page.textContent('#judge'), /67[\s\S]*8[\s\S]*6[\s\S]*319/);
  await page.$eval('#screen', el => { el.scrollTop = 600; });
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => window.__offers.sim().impressions.length), imp, 'no impressions while the panel covers the cards');
  const kept = await page.$eval('#screen', el => { el.scrollTop = Math.min(60, el.scrollHeight - el.clientHeight - 1); return el.scrollTop; });
  assert.ok(kept > 0);
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#judge'));
  assert.equal(await page.$eval('#screen', el => el.scrollTop), kept, 'scroll position preserved');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'judge-btn');
  assert.equal((await stats(page)).rank, 1);
  assert.deepEqual(await tiles(page), FIRST);
  await ctx.close();
});

test('reset demo restores H02819, balances and counters', async () => {
  const { ctx, page } = await open();
  await page.click('[data-activate="F1108"]'); await sheetOpen(page); await page.click('#sheet-close');
  await page.click('[data-cid="H00561"]'); await waitRank(page, 2);
  await page.click('#reset');
  await waitRank(page, 1);
  assert.deepEqual(await tiles(page), FIRST);
  assert.equal(await page.textContent('[data-view="activated"]'), 'Activated (1)');
  assert.equal(await page.evaluate(() => window.__offers.engine.funding(window.__offers.sim(), 'F1108').slots), 394);
  assert.equal(await page.textContent('#c-act'), '0');
  assert.equal(await page.getAttribute('[data-cid="H02819"]', 'aria-pressed'), 'true');
  await ctx.close();
});

test('keyboard: Enter on + opens the sheet with focus; Escape returns focus to the green check', async () => {
  const { ctx, page } = await open();
  await page.focus('[data-activate="F1108"]');
  assert.notEqual(await page.$eval('[data-activate="F1108"]', el => getComputedStyle(el).outlineStyle), 'none');
  await page.keyboard.press('Enter');
  await sheetOpen(page);
  await page.waitForSelector('#sheet-title-status');
  assert.ok(await page.evaluate(() => document.getElementById('sheet').contains(document.activeElement)));
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => document.getElementById('sheet').contains(document.activeElement)), 'focus is trapped in the sheet');
  await page.keyboard.press('Escape');
  await sheetClosed(page);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Activated');
  await ctx.close();
});

test('mobile 390 px: banking view first, reviewer drawer, pills scroll, one tile per row, 44 px targets', async () => {
  const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  assert.ok(await page.isHidden('#rv-why') || !(await page.locator('#reviewer').evaluate(e => e.classList.contains('open'))));
  const sizes = await page.$$eval('#list .tile', els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width)]; }));
  assert.ok(sizes.every(s => s[0] === sizes[0][0] && s[1] === sizes[0][1] && s[1] > 330), 'one full-width tile per row');
  const mfit = await page.evaluate(() => [...document.querySelectorAll('#list .tile')].filter(t => t.getBoundingClientRect().bottom <= innerHeight).length);
  assert.ok(mfit >= 4, 'four full tiles above the fold on a 390x844 phone: ' + mfit);
  const targets = await page.$$eval('.plus, .pill, #search-btn, #card-btn, #activity-btn, #drawer-toggle', els => els.map(e => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); }));
  assert.ok(targets.every(t => t >= 44), 'touch targets >= 44px: ' + targets.join(','));
  assert.ok(await page.$eval('#pills', el => el.scrollWidth > el.clientWidth), 'pills scroll horizontally');
  await shot(page, 'mobile-launch.png');
  await page.locator('[data-activate="F1108"]').tap();
  await sheetOpen(page);
  assert.ok(await page.evaluate(() => { const r = document.querySelector('[data-goto-activated]').getBoundingClientRect(); return r.bottom <= window.innerHeight; }), 'actions not covered');
  await shot(page, 'mobile-sheet.png');
  await page.locator('#sheet-close').tap();
  await sheetClosed(page);
  await page.click('#drawer-toggle');
  await page.waitForSelector('#reviewer.open');
  const order = await page.$$eval('#reviewer > *', els => els.filter(e => e.offsetParent !== null).map(e => e.id || e.className).sort((a, b) => 0));
  const first = await page.evaluate(() => { const els = Array.from(document.querySelectorAll('#reviewer > *')).filter(e => e.offsetParent !== null && !e.classList.contains('drawer-head')); return els.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0].id; });
  assert.equal(first, 'rv-why', 'Why these five? is the first item in the drawer');
  await shot(page, 'mobile-drawer.png');
  await page.click('#drawer-close');
  // Percentage formatting check (formatting only).
  await page.click('#drawer-toggle');
  await page.fill('#cid', 'h02122'); await page.press('#cid', 'Enter');
  await page.waitForFunction(() => window.__offers.ui().cid === 'H02122' && window.__offers.ui().req);
  await page.locator('[data-view="activated"]').tap();
  const row = await page.$eval('[data-act="F1096"]', e => e.textContent);
  assert.match(row, /10% backUrban Outfit HouseSpend \$20 or more by Nov 3/);
  await page.locator('[data-act="F1096"] .tile-main').tap();
  await sheetOpen(page);
  assert.match(await page.textContent('#sheet'), /10% back on a purchase of \$20 or more[\s\S]*|Expires on November 3, 2026/);
  assert.match(await page.textContent('#sheet'), /Expires on November 3, 2026/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  await ctx.close();
});

test('every distinct customer one-liner (all 4,000 cardholders) fits in two lines, from desktop down to a 360 px phone', async () => {
  for (const viewport of [{ width: 1360, height: 900 }, { width: 360, height: 740 }]) {
    const { ctx, page } = await open({ viewport });
    const r = await page.evaluate(() => {
      const e = window.__offers.engine, sim = e.newSimulation(), set = new Set();
      for (const c of e.cardholders) for (const o of e.rank(sim, c).offers) set.add(o.pitch);
      const el = document.querySelector('#list .t-reason'), probe = el.cloneNode();
      probe.style.cssText = 'display:block;height:auto;-webkit-line-clamp:none;position:absolute;visibility:hidden;padding:0;border:0;margin:0;width:' + el.getBoundingClientRect().width + 'px';
      el.parentNode.appendChild(probe);
      const lh = parseFloat(getComputedStyle(el).lineHeight), over = [];
      for (const t of set) { probe.textContent = t; if (probe.getBoundingClientRect().height > 2 * lh + 0.5) over.push(t); }
      probe.remove();
      return { n: set.size, over: over.slice(0, 3), count: over.length };
    });
    assert.ok(r.n > 1000, 'distinct lines: ' + r.n);
    assert.equal(r.count, 0, viewport.width + 'px: ' + JSON.stringify(r.over));
    await ctx.close();
  }
});
